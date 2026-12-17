import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Flag,
  Loader2,
  Mail,
  Plus,
  Sparkles,
} from 'lucide-react';
import type {
  JobCardView,
  OutreachMessage,
  RecruiterContact,
  ReportTargetType,
} from '../types.ts';
import { api } from '../lib/api.ts';

export function OutreachView({
  onOpenReport,
}: {
  onOpenReport: (targetType: ReportTargetType, targetId: string, label: string) => void;
}) {
  const [contacts, setContacts] = useState<RecruiterContact[]>([]);
  const [jobs, setJobs] = useState<JobCardView[]>([]);
  const [messages, setMessages] = useState<OutreachMessage[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedContactId, setSelectedContactId] = useState('');
  const [selectedJobId, setSelectedJobId] = useState('');
  const [generating, setGenerating] = useState(false);

  const [showAddContact, setShowAddContact] = useState(false);
  const [newCompany, setNewCompany] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newSourceUrl, setNewSourceUrl] = useState('');

  const [activeMsg, setActiveMsg] = useState<OutreachMessage | null>(null);
  const [editSubject, setEditSubject] = useState('');
  const [editBody, setEditBody] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmSendModal, setConfirmSendModal] = useState<OutreachMessage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, jRes, mRes] = await Promise.all([
        api.listContacts(),
        api.listJobs({ sort: 'match' }),
        api.listOutreach(),
      ]);
      setContacts(cRes.items);
      setJobs(jRes.items);
      setMessages(mRes.items);
      if (cRes.items[0] && !selectedContactId) {
        setSelectedContactId(cRes.items[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load outreach workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const created = await api.createContact({
        company: newCompany,
        email: newEmail,
        name: newName || undefined,
        role_title: newRole || undefined,
        source_url: newSourceUrl || undefined,
        city: 'Bengaluru',
      });
      setContacts([created, ...contacts]);
      setSelectedContactId(created.id);
      setShowAddContact(false);
      setNewCompany('');
      setNewName('');
      setNewRole('');
      setNewEmail('');
      setNewSourceUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add contact.');
    }
  };

  const handleGenerate = async () => {
    if (!selectedContactId) {
      setError('Select or add a Bengaluru recruiter contact first.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const msg = await api.prepareOutreach(selectedContactId, selectedJobId || undefined);
      setMessages([msg, ...messages]);
      setActiveMsg(msg);
      setEditSubject(msg.subject);
      setEditBody(msg.body);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Outreach draft generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!activeMsg) return;
    setError(null);
    try {
      const updated = await api.updateOutreach(activeMsg.id, {
        version: activeMsg.version,
        recipient: activeMsg.recipient,
        subject: editSubject,
        body: editBody,
      });
      setActiveMsg(updated);
      setMessages(messages.map((m) => (m.id === updated.id ? { ...m, ...updated } : m)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save draft edits.');
    }
  };

  const handleOpenMailApp = async (msg: OutreachMessage) => {
    await api.markOutreachOpened(msg.id);
    const mailto = `mailto:${encodeURIComponent(msg.recipient)}?subject=${encodeURIComponent(
      editSubject || msg.subject
    )}&body=${encodeURIComponent(editBody || msg.body)}`;
    window.location.href = mailto;
    await load();
  };

  const handleConfirmReportedSent = async () => {
    if (!confirmSendModal) return;
    await api.markOutreachSent(confirmSendModal.id);
    setConfirmSendModal(null);
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Referrals &amp; Recruiter Outreach
          </h1>
          <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
            Add verified hiring contacts you found, draft grounded emails from confirmed facts, and review before sending.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddContact(!showAddContact)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Recruiter Contact</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {showAddContact && (
        <form onSubmit={handleAddContact} className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <h2 className="font-display text-base font-bold">Add Verified Recruiter Contact</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              value={newCompany}
              onChange={(e) => setNewCompany(e.target.value)}
              placeholder="Company (e.g. Razorpay)"
              className="px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
            />
            <input
              required
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="Recruiter email"
              className="px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
            />
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Contact name (optional)"
              className="px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
            />
            <input
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              placeholder="Title (e.g. University Recruiter)"
              className="px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
            />
            <input
              type="url"
              value={newSourceUrl}
              onChange={(e) => setNewSourceUrl(e.target.value)}
              placeholder="Source URL (where you found it)"
              className="sm:col-span-2 px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
            />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]">
              Save Contact
            </button>
            <button type="button" onClick={() => setShowAddContact(false)} className="px-4 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]">
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Generator Panel */}
      <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
        <h2 className="font-display text-base font-bold">Draft Grounded Outreach Email</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="out-contact" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
              Verified Recruiter / Official Inbox
            </label>
            <select
              id="out-contact"
              value={selectedContactId}
              onChange={(e) => setSelectedContactId(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
            >
              {contacts.length === 0 ? (
                <option value="">Add a recruiter contact first</option>
              ) : (
                contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company} — {c.name || c.role_title || c.email} ({c.verification_status.replace(/_/g, ' ')})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label htmlFor="out-job" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
              Target Job (optional)
            </label>
            <select
              id="out-job"
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
            >
              <option value="">General early-career inquiry</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.company} — {j.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          disabled={generating || loading}
          onClick={handleGenerate}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          <span>{generating ? 'Drafting Email...' : 'Generate Draft'}</span>
        </button>
      </div>

      {/* Active Draft Editor */}
      {activeMsg && (
        <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <div className="flex items-center justify-between gap-4 border-b border-[#DDE0DA] dark:border-[#30332F] pb-3">
            <div>
              <h2 className="font-display text-base font-bold">
                Review Draft (To: {activeMsg.recipient})
              </h2>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Compose links cannot attach files automatically — attach your PDF resume manually in your mail app.
              </p>
            </div>
            <span className="font-mono text-xs capitalize">
              {activeMsg.user_reported_sent ? 'You reported sending' : activeMsg.status.replace(/_/g, ' ')}
            </span>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="draft-subj" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                Subject (max 80 chars)
              </label>
              <input
                id="draft-subj"
                maxLength={80}
                value={editSubject}
                onChange={(e) => setEditSubject(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
              />
            </div>

            <div>
              <label htmlFor="draft-body" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                Body
              </label>
              <textarea
                id="draft-body"
                rows={7}
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleSaveEdit}
              className="px-4 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
            >
              Save Edits
            </button>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(`Subject: ${editSubject}\n\n${editBody}`);
                setCopiedId(activeMsg.id);
                setTimeout(() => setCopiedId(null), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
            >
              {copiedId === activeMsg.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId === activeMsg.id ? 'Copied' : 'Copy Text'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleOpenMailApp(activeMsg)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Open in Mail App</span>
              <ExternalLink className="w-3 h-3" />
            </button>
            {activeMsg.status === 'opened_externally' && (
              <button
                type="button"
                onClick={() => setConfirmSendModal(activeMsg)}
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#1F6F5C] text-[#1F6F5C] dark:border-[#5CC2A7] dark:text-[#5CC2A7]"
              >
                Mark as Sent
              </button>
            )}
          </div>
        </div>
      )}

      {/* Contacts Directory & Draft History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-3">
          <h2 className="font-display text-base font-bold">Saved Contacts ({contacts.length})</h2>
          {contacts.length === 0 ? (
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
              No synthetic contacts pre-loaded. Click &ldquo;Add Recruiter Contact&rdquo; above to add a real hiring email you verified.
            </p>
          ) : (
            contacts.map((c) => (
              <div key={c.id} className="border-b border-[#DDE0DA] dark:border-[#30332F] pb-3 last:border-0 text-sm flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{c.company} · {c.name || c.role_title || 'Hiring Inbox'}</p>
                  <p className="text-xs font-mono text-[#5D625D] dark:text-[#A5AAA4]">{c.email}</p>
                  <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                    {c.verification_status.replace(/_/g, ' ')} {c.source_url ? `· ${c.source_url}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenReport('recruiter_contact', c.id, `${c.company} (${c.email})`)}
                  className="text-xs text-[#5D625D] hover:text-red-600 shrink-0"
                >
                  <Flag className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-3">
          <h2 className="font-display text-base font-bold">Outreach History ({messages.length})</h2>
          {messages.length === 0 ? (
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">No outreach drafts yet.</p>
          ) : (
            messages.map((m) => (
              <div key={m.id} className="border-b border-[#DDE0DA] dark:border-[#30332F] pb-3 last:border-0 flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveMsg(m);
                      setEditSubject(m.subject);
                      setEditBody(m.body);
                    }}
                    className="font-medium truncate block hover:underline text-left"
                  >
                    {m.subject}
                  </button>
                  <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                    {m.recipient} · {m.user_reported_sent ? 'You reported sending' : m.status.replace(/_/g, ' ')}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {confirmSendModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <h3 className="font-display text-lg font-bold">Confirm Outreach Sent</h3>
            <div className="text-xs space-y-1 bg-[#F1F2EF] dark:bg-[#121312] p-3 rounded-xl">
              <p><span className="font-semibold">To:</span> {confirmSendModal.recipient}</p>
              <p><span className="font-semibold">Subject:</span> {confirmSendModal.subject}</p>
            </div>
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
              Confirm only if you sent this email from your mail client. It will be labelled &ldquo;You reported sending&rdquo;.
            </p>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setConfirmSendModal(null)} className="px-4 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]">
                Cancel
              </button>
              <button type="button" onClick={handleConfirmReportedSent} className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]">
                Confirm Sent
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
