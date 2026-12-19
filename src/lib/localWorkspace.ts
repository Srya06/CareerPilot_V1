export interface LocalNoteItem {
  id: string;
  title: string;
  body: string;
  updated_at: string;
  sync_state: 'synced' | 'local_only' | 'conflict';
}

export type MergeResolution = 'keep_local' | 'keep_server' | 'conflict' | 'identical';

export interface NoteMergeResult {
  resolution: MergeResolution;
  merged: LocalNoteItem;
}

const NOTES_STORAGE_KEY = 'cp_local_workspace_notes_v1';

/**
 * Deterministic conflict check — NEVER silently overwrites newer user changes.
 */
export function resolveNoteConflict(local: LocalNoteItem, server: LocalNoteItem): NoteMergeResult {
  if (local.body === server.body && local.title === server.title) {
    return { resolution: 'identical', merged: { ...server, sync_state: 'synced' } };
  }
  const localMs = Date.parse(local.updated_at);
  const serverMs = Date.parse(server.updated_at);
  if (!Number.isFinite(localMs) || !Number.isFinite(serverMs)) {
    return {
      resolution: 'conflict',
      merged: { ...local, sync_state: 'conflict' },
    };
  }
  if (localMs === serverMs) {
    return {
      resolution: 'conflict',
      merged: { ...local, sync_state: 'conflict' },
    };
  }
  if (localMs > serverMs) {
    return {
      resolution: 'keep_local',
      merged: { ...local, sync_state: 'local_only' },
    };
  }
  return {
    resolution: 'keep_server',
    merged: { ...server, sync_state: 'synced' },
  };
}

export function loadLocalWorkspaceNotes(): LocalNoteItem[] {
  try {
    const raw = localStorage.getItem(NOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? (parsed as LocalNoteItem[]).filter((n) => n && typeof n.id === 'string' && typeof n.title === 'string')
      : [];
  } catch {
    return [];
  }
}

export function saveLocalWorkspaceNotes(notes: LocalNoteItem[]): void {
  try {
    localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));
  } catch {
    // Gracefully ignore private-mode or quota errors
  }
}

export function validateWorkspaceExportBundle(raw: unknown): { ok: boolean; notes: LocalNoteItem[] } {
  if (!raw || typeof raw !== 'object') return { ok: false, notes: [] };
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.notes)) return { ok: false, notes: [] };
  const notes: LocalNoteItem[] = [];
  for (const item of obj.notes) {
    if (!item || typeof item !== 'object') return { ok: false, notes: [] };
    const n = item as Record<string, unknown>;
    if (typeof n.id !== 'string' || typeof n.title !== 'string' || typeof n.body !== 'string') {
      return { ok: false, notes: [] };
    }
    notes.push({
      id: n.id,
      title: n.title.slice(0, 160),
      body: n.body.slice(0, 10000),
      updated_at: typeof n.updated_at === 'string' ? n.updated_at : new Date().toISOString(),
      sync_state: 'local_only',
    });
  }
  return { ok: true, notes };
}
