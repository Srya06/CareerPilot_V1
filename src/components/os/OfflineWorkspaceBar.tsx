import React, { useEffect, useState } from 'react';
import { Download, HardDrive, Plus, Trash2, Upload, Wifi, WifiOff, X } from 'lucide-react';
import {
  loadLocalWorkspaceNotes,
  resolveNoteConflict,
  saveLocalWorkspaceNotes,
  validateWorkspaceExportBundle,
  type LocalNoteItem,
} from '../../lib/localWorkspace.ts';

export function OfflineWorkspaceBar() {
  const [online, setOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<LocalNoteItem[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setNotes(loadLocalWorkspaceNotes());
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const persist = (next: LocalNoteItem[]) => {
    setNotes(next);
    saveLocalWorkspaceNotes(next);
  };

  const addNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !body.trim()) return;
    const item: LocalNoteItem = {
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `n-${Date.now()}`,
      title: title.trim() || 'Scratch Note',
      body: body.trim(),
      updated_at: new Date().toISOString(),
      sync_state: 'local_only',
    };
    persist([item, ...notes]);
    setTitle('');
    setBody('');
  };

  const removeNote = (id: string) => {
    persist(notes.filter((n) => n.id !== id));
  };

  const exportBundle = () => {
    const blob = new Blob([JSON.stringify({ version: 1, notes }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'careerpilot-local-notes.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const importBundle = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? '{}'));
        const validated = validateWorkspaceExportBundle(parsed);
        if (!validated.ok) {
          setMessage('Invalid notes bundle file.');
          return;
        }
        const byId = new Map(notes.map((n) => [n.id, n]));
        let conflicts = 0;
        for (const incoming of validated.notes) {
          const existing = byId.get(incoming.id);
          if (!existing) {
            byId.set(incoming.id, incoming);
          } else {
            const res = resolveNoteConflict(existing, incoming);
            if (res.resolution === 'conflict') conflicts += 1;
            byId.set(incoming.id, res.merged);
          }
        }
        persist(Array.from(byId.values()));
        setMessage(
          conflicts > 0
            ? `Imported with ${conflicts} conflict(s) flagged — nothing overwritten.`
            : `Imported ${validated.notes.length} note(s).`
        );
      } catch {
        setMessage('Could not parse JSON file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] hover:border-[#1F6F5C] whitespace-nowrap"
        title="Local-first scratch notes (saved on this device)"
      >
        {online ? (
          <Wifi className="w-3 h-3 text-[#1F6F5C] dark:text-[#5CC2A7]" />
        ) : (
          <WifiOff className="w-3 h-3 text-[#B7791F] dark:text-[#E5B85B]" />
        )}
        <span className="hidden sm:inline">{online ? 'Notes' : 'Offline Notes'}</span>
        {notes.length > 0 && (
          <span className="font-mono text-[10px] text-[#5D625D] dark:text-[#A5AAA4]">
            {notes.length}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30">
          <div className="w-full max-w-md bg-[#FAF9F6] dark:bg-[#121312] h-full border-l border-[#E5E2DA] dark:border-[#30332F] flex flex-col">
            <div className="p-4 border-b border-[#E5E2DA] dark:border-[#30332F] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
                <div>
                  <h2 className="font-display text-sm font-bold">Local-First Career Notes</h2>
                  <p className="text-[11px] text-[#5D625D] dark:text-[#A5AAA4]">
                    Stored on this device · {online ? 'Online' : 'Offline mode'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notes drawer"
                className="p-1.5 rounded-lg hover:bg-[#E7E4DC] dark:hover:bg-[#272A27]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 flex-1 overflow-y-auto space-y-4">
              {message && (
                <div className="rounded-lg border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-2.5 text-xs">
                  {message}
                </div>
              )}

              <form onSubmit={addNote} className="space-y-2">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Note title (e.g. Acme interview talking points)"
                  className="w-full rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] px-3 py-2 text-xs"
                />
                <textarea
                  rows={3}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write offline-safe notes..."
                  className="w-full rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save Local Note</span>
                </button>
              </form>

              <div className="space-y-2">
                {notes.length === 0 ? (
                  <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                    No local notes yet. Export or import JSON anytime.
                  </p>
                ) : (
                  notes.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-3 space-y-1 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold">{n.title}</p>
                        <button
                          type="button"
                          onClick={() => removeNote(n.id)}
                          aria-label={`Delete ${n.title}`}
                          className="text-[#5D625D] hover:text-[#A63A34]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[#5D625D] dark:text-[#A5AAA4] whitespace-pre-wrap">{n.body}</p>
                      <p className="text-[10px] text-[#5D625D] dark:text-[#A5AAA4]">
                        {n.sync_state === 'conflict' ? 'Conflict flagged · ' : 'Local · '}
                        {new Date(n.updated_at).toLocaleString()}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="p-4 border-t border-[#E5E2DA] dark:border-[#30332F] flex items-center gap-2">
              <button
                type="button"
                onClick={exportBundle}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>
              <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Import JSON</span>
                <input
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={(e) => importBundle(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
