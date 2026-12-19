import test from 'node:test';
import assert from 'node:assert/strict';
import {
  executeAutopilotRule,
  getOrInitAutopilotRules,
  resetAutopilotStateForTests,
  updateAutopilotRule,
} from './autopilot.ts';

test('Career Autopilot enforces idempotency and paused state cleanly', () => {
  resetAutopilotStateForTests();
  const userId = 'u-auto-1';
  const rules = getOrInitAutopilotRules(userId);
  assert.equal(rules.length, 10);
  assert.equal(rules.find((r) => r.rule_key === 'recruiter_reply_check')?.enabled, false);

  const first = executeAutopilotRule({
    userId,
    ruleKey: 'high_match_alerts',
    runKey: 'run-1',
    jobs: [],
    matches: [{ id: 'm1', job_id: 'j1', score: 82, eligibility: 'eligible', breakdown_json: {} } as never],
    applications: [],
    followUps: [],
  });
  assert.equal(first.log.status, 'succeeded');
  assert.equal(first.created.length, 1);

  const duplicate = executeAutopilotRule({
    userId,
    ruleKey: 'high_match_alerts',
    runKey: 'run-1',
    jobs: [],
    matches: [],
    applications: [],
    followUps: [],
  });
  assert.equal(duplicate.log.status, 'skipped_duplicate');
  assert.equal(duplicate.created.length, 0);

  updateAutopilotRule(userId, 'high_match_alerts', { enabled: false });
  const paused = executeAutopilotRule({
    userId,
    ruleKey: 'high_match_alerts',
    runKey: 'run-2',
    jobs: [],
    matches: [],
    applications: [],
    followUps: [],
  });
  assert.equal(paused.log.status, 'skipped_paused');
});

test('POST /v2/autopilot/:ruleKey/run returns { log, notifications, rule } matching frontend contract', async () => {
  resetAutopilotStateForTests();
  const express = (await import('express')).default;
  const http = await import('node:http');
  const { createV2OsRouter } = await import('./v2OsRouter.ts');
  const { resolveFeatureFlags } = await import('./featureFlags.ts');
  const { IsolatedDevMemoryRepository } = await import('./repository.ts');

  const app = express();
  app.use(express.json());
  const repo = new IsolatedDevMemoryRepository();
  const router = createV2OsRouter({
    getRepo: () => repo,
    getFlags: () => resolveFeatureFlags({}),
    requireAuth: (req, _res, next) => {
      (req as { user?: { userId: string; email: string; role: string } }).user = {
        userId: 'u-http-1',
        email: 'dev@example.com',
        role: 'user',
      };
      next();
    },
    requireAdmin: (_req, _res, next) => next(),
  });
  app.use('/api/v2', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  try {
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/v2/autopilot/daily_job_discovery/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ run_key: 'http-run-1' }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      log?: { status?: string; rule_key?: string };
      notifications?: unknown[];
      rule?: { rule_key?: string; last_status?: string; last_run_at?: string | null };
    };
    assert.ok(body.log, 'expected log in response');
    assert.equal(body.log?.rule_key, 'daily_job_discovery');
    assert.equal(body.log?.status, 'succeeded');
    assert.ok(Array.isArray(body.notifications), 'expected notifications array in response');
    assert.ok(body.rule, 'expected updated rule in response');
    assert.equal(body.rule?.rule_key, 'daily_job_discovery');
    assert.equal(body.rule?.last_status, 'succeeded');
    assert.ok(body.rule?.last_run_at);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
