import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveNoteConflict, validateWorkspaceExportBundle } from './localWorkspace.ts';

test('resolveNoteConflict never silently overwrites newer local notes', () => {
  const local = { id: '1', title: 'Prep', body: 'New local edit', updated_at: '2026-12-19T10:00:00Z', sync_state: 'local_only' as const };
  const server = { id: '1', title: 'Prep', body: 'Older server copy', updated_at: '2026-12-19T09:00:00Z', sync_state: 'synced' as const };
  assert.equal(resolveNoteConflict(local, server).resolution, 'keep_local');
  assert.equal(resolveNoteConflict(server, local).resolution, 'keep_server');

  const tie = { ...server, updated_at: local.updated_at };
  assert.equal(resolveNoteConflict(local, tie).resolution, 'conflict');
  assert.equal(resolveNoteConflict(local, tie).merged.sync_state, 'conflict');
});

test('validateWorkspaceExportBundle rejects malformed bundles and normalizes valid ones', () => {
  assert.equal(validateWorkspaceExportBundle({ bad: true }).ok, false);
  const ok = validateWorkspaceExportBundle({
    notes: [{ id: 'n1', title: 'My Note', body: 'Draft text', updated_at: '2026-12-19T00:00:00Z' }],
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.notes[0].sync_state, 'local_only');
});
