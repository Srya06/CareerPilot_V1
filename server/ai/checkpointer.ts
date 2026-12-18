import {
  BaseCheckpointSaver,
  type Checkpoint,
  type CheckpointListOptions,
  type CheckpointMetadata,
  type CheckpointTuple,
  type ChannelVersions,
} from '@langchain/langgraph-checkpoint';
import type { RunnableConfig } from '@langchain/core/runnables';
import type { CareerRepository } from '../repository.ts';

interface StoredCheckpointEnvelope {
  checkpoint_type: string;
  checkpoint_b64: string;
  metadata_type: string;
  metadata_b64: string;
  pending_writes: {
    task_id: string;
    channel: string;
    value_type: string;
    value_b64: string;
  }[];
}

function getThreadId(config: RunnableConfig): string {
  const tid = config.configurable?.thread_id;
  if (typeof tid !== 'string' || !tid) {
    throw new Error('LangGraph configurable.thread_id is required.');
  }
  return tid;
}

function getCheckpointNs(config: RunnableConfig): string {
  return typeof config.configurable?.checkpoint_ns === 'string'
    ? config.configurable.checkpoint_ns
    : '';
}

function getUserIdFromConfig(config: RunnableConfig, threadId: string): string | null {
  const configuredUser = config.configurable?.user_id;
  if (typeof configuredUser === 'string' && configuredUser.length > 0) {
    // Enforce user-scoped thread_id isolation so user A cannot inspect user B's checkpoint
    if (!threadId.includes(`:${configuredUser}:`) && !threadId.startsWith(`${configuredUser}:`)) {
      throw new Error('Cross-user LangGraph checkpoint thread access denied.');
    }
    return configuredUser;
  }
  return null;
}

export class RepositoryCheckpointSaver extends BaseCheckpointSaver {
  private repo: CareerRepository;

  constructor(repo: CareerRepository) {
    super();
    this.repo = repo;
  }

  async getTuple(config: RunnableConfig): Promise<CheckpointTuple | undefined> {
    const threadId = getThreadId(config);
    const ns = getCheckpointNs(config);
    const requestedUser = getUserIdFromConfig(config, threadId);
    const checkpointId =
      typeof config.configurable?.checkpoint_id === 'string'
        ? config.configurable.checkpoint_id
        : undefined;

    const row = await this.repo.getCheckpoint(threadId, ns, checkpointId);
    if (!row) return undefined;
    if (requestedUser && row.user_id && row.user_id !== requestedUser) {
      return undefined;
    }

    const env = row.checkpoint_json as unknown as StoredCheckpointEnvelope;
    const checkpoint = (await this.serde.loadsTyped(
      env.checkpoint_type,
      Buffer.from(env.checkpoint_b64, 'base64')
    )) as Checkpoint;
    const metadata = (await this.serde.loadsTyped(
      env.metadata_type,
      Buffer.from(env.metadata_b64, 'base64')
    )) as CheckpointMetadata;

    const pendingWrites = await Promise.all(
      (env.pending_writes ?? []).map(async (w) => {
        const val = await this.serde.loadsTyped(w.value_type, Buffer.from(w.value_b64, 'base64'));
        return [w.task_id, w.channel, val] as [string, string, unknown];
      })
    );

    return {
      config: {
        configurable: {
          thread_id: row.thread_id,
          checkpoint_ns: row.checkpoint_ns,
          checkpoint_id: row.checkpoint_id,
          user_id: row.user_id ?? undefined,
        },
      },
      checkpoint,
      metadata,
      parentConfig: row.parent_checkpoint_id
        ? {
            configurable: {
              thread_id: row.thread_id,
              checkpoint_ns: row.checkpoint_ns,
              checkpoint_id: row.parent_checkpoint_id,
              user_id: row.user_id ?? undefined,
            },
          }
        : undefined,
      pendingWrites,
    };
  }

  async *list(
    config: RunnableConfig,
    options?: CheckpointListOptions
  ): AsyncGenerator<CheckpointTuple> {
    const threadId = getThreadId(config);
    const ns = getCheckpointNs(config);
    const requestedUser = getUserIdFromConfig(config, threadId);
    const rows = await this.repo.listCheckpoints(threadId, ns, options?.limit ?? 10);

    for (const row of rows) {
      if (requestedUser && row.user_id && row.user_id !== requestedUser) continue;
      const tuple = await this.getTuple({
        configurable: {
          thread_id: row.thread_id,
          checkpoint_ns: row.checkpoint_ns,
          checkpoint_id: row.checkpoint_id,
          user_id: requestedUser ?? undefined,
        },
      });
      if (tuple) yield tuple;
    }
  }

  async put(
    config: RunnableConfig,
    checkpoint: Checkpoint,
    metadata: CheckpointMetadata,
    _newVersions: ChannelVersions
  ): Promise<RunnableConfig> {
    const threadId = getThreadId(config);
    const ns = getCheckpointNs(config);
    const userId = getUserIdFromConfig(config, threadId);
    const parentId =
      typeof config.configurable?.checkpoint_id === 'string'
        ? config.configurable.checkpoint_id
        : null;

    const [ckptType, ckptBytes] = await this.serde.dumpsTyped(checkpoint);
    const [metaType, metaBytes] = await this.serde.dumpsTyped(metadata);

    const envelope: StoredCheckpointEnvelope = {
      checkpoint_type: ckptType,
      checkpoint_b64: Buffer.from(ckptBytes).toString('base64'),
      metadata_type: metaType,
      metadata_b64: Buffer.from(metaBytes).toString('base64'),
      pending_writes: [],
    };

    await this.repo.putCheckpoint({
      thread_id: threadId,
      checkpoint_ns: ns,
      checkpoint_id: checkpoint.id,
      parent_checkpoint_id: parentId,
      user_id: userId,
      checkpoint_json: envelope as unknown as Record<string, unknown>,
      metadata_json: (metadata as unknown as Record<string, unknown>) ?? {},
      created_at: new Date().toISOString(),
    });

    return {
      configurable: {
        thread_id: threadId,
        checkpoint_ns: ns,
        checkpoint_id: checkpoint.id,
        user_id: userId ?? undefined,
      },
    };
  }

  async putWrites(
    config: RunnableConfig,
    writes: [string, unknown][],
    taskId: string
  ): Promise<void> {
    const threadId = getThreadId(config);
    const ns = getCheckpointNs(config);
    const checkpointId =
      typeof config.configurable?.checkpoint_id === 'string'
        ? config.configurable.checkpoint_id
        : undefined;
    if (!checkpointId) return;

    const row = await this.repo.getCheckpoint(threadId, ns, checkpointId);
    if (!row) return;
    const env = row.checkpoint_json as unknown as StoredCheckpointEnvelope;
    const serializedWrites = await Promise.all(
      writes.map(async ([channel, value]) => {
        const [vType, vBytes] = await this.serde.dumpsTyped(value);
        return {
          task_id: taskId,
          channel,
          value_type: vType,
          value_b64: Buffer.from(vBytes).toString('base64'),
        };
      })
    );
    env.pending_writes = [...(env.pending_writes ?? []), ...serializedWrites];
    await this.repo.putCheckpoint({
      ...row,
      checkpoint_json: env as unknown as Record<string, unknown>,
    });
  }

  async deleteThread(threadId: string): Promise<void> {
    await this.repo.deleteCheckpointThread(threadId);
  }
}
