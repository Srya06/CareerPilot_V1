import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Flag,
  Loader2,
  Mail,
  Plus,
  Search,
  Send,
  Sparkles,
} from 'lucide-react';
import type {
  JobCardView,
  OutreachChannel,
  OutreachMessage,
  RecruiterContact,
  ReportTargetType,
} from '../types.ts';
import { api } from '../lib/api.ts';
import {
  connectGmailWithGoogle,
  createGmailDraft,
  disconnectGmail,
  getGmailSessionSnapshot,
  sendGmailMessage,
  subscribeGmailAuth,
  type GmailSessionState,
} from '../lib/gmail.ts';
import { safeExternalHref } from '../lib/urlSafety.ts';

function GoogleLogoSvg() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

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
  const [channel, setChannel] = useState<OutreachChannel>('email');
  const [generating, setGenerating] = useState(false);

  const [gmailSession, setGmailSession] = useState<GmailSessionState>(() => getGmailSessionSnapshot());
  const [gmailBusy, setGmailBusy] = useState(false);
  const [discoveringContacts, setDiscoveringContacts] = useState(false);
  const [discoveryNotice, setDiscoveryNotice] = useState<string | null>(null);
  const [gmailNotice, setGmailNotice] = useState<string | null>(null);

  const [showAddContact, setShowAddContact] = useState(false);
  const [newCompany, setNewCompany] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newSourceUrl, setNewSourceUrl] = useState('');

  const [activeMsg, setActiveMsg] = useState<OutreachMessage | null>(null);
  const [editChannel, setEditChannel] = useState<OutreachChannel>('email');
  const [editSubject, setEditSubject] = useState('');
  const [editBody, setEditBody] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmSendModal, setConfirmSendModal] = useState<OutreachMessage | null>(null);
  const [confirmGmailSendModal, setConfirmGmailSendModal] = useState<{
    msg: OutreachMessage;
    subject: string;
    body: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const generatorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const unsub = subscribeGmailAuth(setGmailSession);
    return () => unsub();
  }, []);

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
      if (jRes.items[0] && !selectedJobId) {
        setSelectedJobId(jRes.items[0].id);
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

  const handleConnectGmail = async () => {
    setGmailBusy(true);
    setError(null);
    setGmailNotice(null);
    try {
      const session = await connectGmailWithGoogle();
      setGmailSession(session);
      setGmailNotice(
        session.email
          ? `Connected Gmail (${session.email}). You can now save drafts and send confirmed emails directly.`
          : 'Connected Gmail. You can now save drafts and send confirmed emails directly.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect Gmail with Google.');
    } finally {
      setGmailBusy(false);
    }
  };

  const handleDisconnectGmail = async () => {
    setGmailBusy(true);
    setError(null);
    setGmailNotice(null);
    try {
      await disconnectGmail();
      setGmailSession({ connected: false, email: null, displayName: null, hasAccessToken: false });
      setGmailNotice('Disconnected Gmail access.');
    } finally {
      setGmailBusy(false);
    }
  };

  const handleDiscoverLiveContacts = async () => {
    setDiscoveringContacts(true);
    setError(null);
    setDiscoveryNotice(null);
    try {
      const res = await api.discoverLiveContacts();
      setContacts(res.items);
      if (res.items[0] && !selectedContactId) {
        setSelectedContactId(res.items[0].id);
      }
      if (res.discovered_count > 0) {
        setDiscoveryNotice(
          `Checked ${res.checked_jobs} live job listings (${res.scanned_urls} pages): found ${res.discovered_count} verified HR/hiring email(s) (${res.contacts_added} new saved).`
        );
      } else {
        setDiscoveryNotice(
          `Checked ${res.checked_jobs} live job listings (${res.scanned_urls} pages): none of those public postings published a direct HR email. You can add any verified contact manually below.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan live job listings for HR contacts.');
    } finally {
      setDiscoveringContacts(false);
    }
  };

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
      setError('Discover or add a verified hiring contact first.');
      return;
    }
    setGenerating(true);
    setError(null);
    setGmailNotice(null);
    try {
      const msg = await api.prepareOutreach(selectedContactId, selectedJobId || undefined, channel);
      setMessages([msg, ...messages]);
      setActiveMsg(msg);
      setEditChannel(msg.channel ?? channel);
      setEditSubject(msg.subject);
      setEditBody(msg.body);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Outreach draft generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const syncEditsIfDirty = async (msg: OutreachMessage): Promise<OutreachMessage> => {
    const isDirty =
      editSubject !== msg.subject ||
      editBody !== msg.body ||
      editChannel !== (msg.channel ?? 'email');
    if (!isDirty) return msg;
    const updated = await api.updateOutreach(msg.id, {
      version: msg.version,
      recipient: msg.recipient,
      subject: editSubject,
      body: editBody,
      channel: editChannel,
    });
    setActiveMsg(updated);
    setMessages((prev) => prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m)));
    return updated;
  };

  const handleSaveEdit = async () => {
    if (!activeMsg) return;
    if (editChannel === 'linkedin_note' && editBody.length > 300) {
      setError(`LinkedIn connection note exceeds 300 characters (${editBody.length}/300).`);
      return;
    }
    setError(null);
    try {
      await syncEditsIfDirty(activeMsg);
      setGmailNotice('Saved outreach draft edits.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save draft edits.');
    }
  };

  const handleSaveDraftToGmail = async (msg: OutreachMessage) => {
    setGmailBusy(true);
    setError(null);
    setGmailNotice(null);
    try {
      const synced = await syncEditsIfDirty(msg);
      if (synced.fact_check?.passed === false) {
        setError('Fact-check blocked: remove or verify flagged claims before saving to Gmail.');
        return;
      }
      await createGmailDraft({
        to: synced.recipient,
        subject: synced.subject,
        body: synced.body,
      });
      const latestSession = getGmailSessionSnapshot();
      setGmailSession(latestSession);
      setGmailNotice(`Saved draft to your Gmail Drafts folder (To: ${synced.recipient}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save draft to Gmail.');
    } finally {
      setGmailBusy(false);
    }
  };

  const handleOpenGmailSendModal = async (msg: OutreachMessage) => {
    setGmailBusy(true);
    setError(null);
    setGmailNotice(null);
    try {
      const synced = await syncEditsIfDirty(msg);
      if (synced.fact_check?.passed === false) {
        setError('Fact-check blocked: edit and verify flagged claims before sending via Gmail.');
        return;
      }
      setConfirmGmailSendModal({
        msg: synced,
        subject: synced.subject,
        body: synced.body,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to prepare email for Gmail send.');
    } finally {
      setGmailBusy(false);
    }
  };

  const handleConfirmSendViaGmail = async () => {
    if (!confirmGmailSendModal) return;
    setGmailBusy(true);
    setError(null);
    setGmailNotice(null);
    try {
      const { msg, subject, body } = confirmGmailSendModal;
      const sent = await sendGmailMessage({
        to: msg.recipient,
        subject,
        body,
      });
      const latestSession = getGmailSessionSnapshot();
      setGmailSession(latestSession);
      await api.markOutreachSentViaGmail(msg.id, sent.messageId || `gmail_${Date.now()}`, msg.recipient);
      setConfirmGmailSendModal(null);
      setGmailNotice(`Email sent via Gmail to ${msg.recipient} and logged in outreach history.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send email via Gmail.');
    } finally {
      setGmailBusy(false);
    }
  };

  const handleOpenMailApp = async (msg: OutreachMessage) => {
    setError(null);
    try {
      await api.markOutreachOpened(msg.id);
      if ((editChannel ?? msg.channel) === 'email') {
        const mailto = `mailto:${encodeURIComponent(msg.recipient)}?subject=${encodeURIComponent(
          editSubject || msg.subject
        )}&body=${encodeURIComponent(editBody || msg.body)}`;
        window.location.href = mailto;
      } else {
        await navigator.clipboard.writeText(editBody || msg.body);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Outreach blocked by verification check.');
    }
  };

  const handleConfirmReportedSent = async () => {
    if (!confirmSendModal) return;
    setError(null);
    try {
      await api.markOutreachSent(confirmSendModal.id);
      setConfirmSendModal(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot confirm outreach send.');
    }
  };

  const activeBlocked = activeMsg?.fact_check?.passed === false;
  const linkedInOver = editChannel === 'linkedin_note' && editBody.length > 300;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Referrals &amp; Recruiter Outreach
          </h1>
          <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
            Extract verified HR contacts from live job postings, connect your Gmail, draft grounded outreach, and review before sending.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={discoveringContacts || loading}
            onClick={() => void handleDiscoverLiveContacts()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] whitespace-nowrap disabled:opacity-50"
          >
            {discoveringContacts ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span>{discoveringContacts ? 'Scanning Live Jobs...' : 'Discover Live HR Contacts'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddContact(!showAddContact)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Recruiter Contact</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {discoveryNotice && (
        <div className="rounded-xl border border-[#1F6F5C]/40 bg-[#1F6F5C]/10 px-4 py-3 text-sm text-[#1F6F5C] dark:text-[#5CC2A7]">
          {discoveryNotice}
        </div>
      )}

      {gmailNotice && (
        <div className="rounded-xl border border-[#1F6F5C]/40 bg-[#1F6F5C]/10 px-4 py-3 text-sm text-[#1F6F5C] dark:text-[#5CC2A7] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{gmailNotice}</span>
        </div>
      )}

      {/* Gmail Connectivity Banner */}
      <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
            <h2 className="font-display text-sm font-bold">
              {gmailSession.connected ? 'Gmail Connected' : 'Connect your Gmail account'}
            </h2>
          </div>
          <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
            {gmailSession.connected
              ? `Signed in as ${gmailSession.email || 'Authorized Google Account'}. Save verified drafts directly to Gmail or send after explicit confirmation.`
              : 'Authorize Gmail (compose & send) to save drafts in Gmail Drafts and send recruiter emails after reviewing Recipient, Subject, and Body. While in testing mode, click "Continue" on the left if Google shows an unverified-app warning.'}
          </p>
        </div>

        {gmailSession.connected ? (
          <button
            type="button"
            disabled={gmailBusy}
            onClick={() => void handleDisconnectGmail()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F] whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {gmailBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Disconnect Gmail</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={gmailBusy}
            onClick={() => void handleConnectGmail()}
            className="inline-flex items-center justify-center gap-2.5 px-4 py-2 rounded-xl text-xs font-semibold bg-white text-[#1F1F1F] border border-[#DDE0DA] shadow-2xs hover:bg-[#FAF9F6] whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {gmailBusy ? <Loader2 className="w-4 h-4 animate-spin text-[#4285F4]" /> : <GoogleLogoSvg />}
            <span>Sign in with Google</span>
          </button>
        )}
      </div>

      {showAddContact && (
        <form onSubmit={handleAddContact} className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold">Add Verified Recruiter Contact</h2>
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
              Store verified hiring emails found on official company pages or job listings in your private workspace.
            </p>
          </div>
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
      <div ref={generatorRef} className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-bold">Draft Grounded Outreach</h2>
          <div className="flex p-1 rounded-xl bg-[#F2F0EB] dark:bg-[#121312] text-xs">
            {[
              { id: 'email' as const, label: 'Email' },
              { id: 'linkedin_note' as const, label: 'LinkedIn Note (≤300 chars)' },
            ].map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => setChannel(ch.id)}
                className={`px-3 py-1.5 rounded-lg font-medium ${
                  channel === ch.id
                    ? 'bg-white dark:bg-[#272A27] text-[#1B1D1B] dark:text-[#ECEDEA] shadow-2xs font-semibold'
                    : 'text-[#5D625D] dark:text-[#A5AAA4]'
                }`}
              >
                {ch.label}
              </button>
            ))}
          </div>
        </div>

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
                <option value="">Discover or add a recruiter contact first</option>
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
          <span>{generating ? 'Drafting...' : channel === 'linkedin_note' ? 'Generate LinkedIn Note' : 'Generate Email Draft'}</span>
        </button>
      </div>

      {/* Active Draft Editor */}
      {activeMsg && (
        <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DDE0DA] dark:border-[#30332F] pb-3">
            <div>
              <h2 className="font-display text-base font-bold">
                Review Draft ({editChannel === 'linkedin_note' ? 'LinkedIn Note' : 'Email'} · To: {activeMsg.recipient})
              </h2>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Every email requires your explicit review &amp; confirmation before sending.
              </p>
            </div>
            <span className="font-mono text-xs capitalize">
              {activeMsg.user_reported_sent ? 'You reported sending' : activeMsg.status.replace(/_/g, ' ')}
            </span>
          </div>

          {activeBlocked && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-1.5 text-xs">
              <p className="font-semibold flex items-center gap-1.5 text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4" /> Fact-Check Blocked (SEC-013)
              </p>
              <p className="text-amber-900 dark:text-amber-200">
                {activeMsg.fact_check?.verdicts.find((v) => v.verdict !== 'supported')?.reason ||
                  'This draft contains skills or numbers not verified in your confirmed profile. Edit and Save before saving to Gmail or sending.'}
              </p>
              {activeMsg.fact_check?.flagged_sentences?.length ? (
                <ul className="list-disc list-inside text-[#5D625D] dark:text-[#A5AAA4]">
                  {activeMsg.fact_check.flagged_sentences.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          )}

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
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="draft-body" className="text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4]">
                  {editChannel === 'linkedin_note' ? 'Connection Note Body' : 'Email Body'}
                </label>
                {editChannel === 'linkedin_note' && (
                  <span
                    className={`font-mono tabular-nums text-xs ${
                      linkedInOver ? 'text-red-600 font-semibold' : 'text-[#5D625D] dark:text-[#A5AAA4]'
                    }`}
                  >
                    {editBody.length} / 300 chars
                  </span>
                )}
              </div>
              <textarea
                id="draft-body"
                rows={editChannel === 'linkedin_note' ? 4 : 7}
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              disabled={linkedInOver}
              onClick={handleSaveEdit}
              className="px-4 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F] disabled:opacity-45"
            >
              Save Edits
            </button>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(
                  editChannel === 'linkedin_note' ? editBody : `Subject: ${editSubject}\n\n${editBody}`
                );
                setCopiedId(activeMsg.id);
                setTimeout(() => setCopiedId(null), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
            >
              {copiedId === activeMsg.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId === activeMsg.id ? 'Copied' : 'Copy Text'}</span>
            </button>
            {editChannel === 'email' && (
              <>
                <button
                  type="button"
                  disabled={activeBlocked || gmailBusy || linkedInOver}
                  onClick={() => void handleSaveDraftToGmail(activeMsg)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border border-[#1F6F5C] text-[#1F6F5C] dark:border-[#5CC2A7] dark:text-[#5CC2A7] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {gmailBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                  <span>Save Draft to Gmail</span>
                </button>
                <button
                  type="button"
                  disabled={activeBlocked || gmailBusy || linkedInOver || activeMsg.status === 'sent'}
                  onClick={() => void handleOpenGmailSendModal(activeMsg)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{activeMsg.status === 'sent' ? 'Sent' : 'Send via Gmail'}</span>
                </button>
                <button
                  type="button"
                  disabled={activeBlocked || linkedInOver}
                  onClick={() => void handleOpenMailApp(activeMsg)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <span>Open in Mail App</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </>
            )}
            {editChannel === 'linkedin_note' && (
              <button
                type="button"
                disabled={activeBlocked || linkedInOver}
                onClick={() => void handleOpenMailApp(activeMsg)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Copy &amp; Mark Opened</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
            {activeMsg.status === 'opened_externally' && (
              <button
                type="button"
                disabled={activeBlocked}
                onClick={() => setConfirmSendModal(activeMsg)}
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#1F6F5C] text-[#1F6F5C] dark:border-[#5CC2A7] dark:text-[#5CC2A7] disabled:opacity-45"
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
              No fabricated contacts here. Click &ldquo;Discover Live HR Contacts&rdquo; to extract verified hiring emails from live job listings, or add one manually.
            </p>
          ) : (
            contacts.map((c) => (
              <div key={c.id} className="border-b border-[#DDE0DA] dark:border-[#30332F] pb-3 last:border-0 text-sm flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium truncate">{c.company} · {c.name || c.role_title || 'Hiring Inbox'}</p>
                  <p className="text-xs font-mono text-[#5D625D] dark:text-[#A5AAA4] truncate">{c.email}</p>
                  <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                    {c.verification_status.replace(/_/g, ' ')} · {c.city}
                    {safeExternalHref(c.source_url) && (
                      <>
                        {' · '}
                        <a
                          href={safeExternalHref(c.source_url)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline hover:text-[#1F6F5C]"
                        >
                          Source link
                        </a>
                      </>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedContactId(c.id);
                      setChannel('email');
                      generatorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-[#1F6F5C] text-[#1F6F5C] dark:border-[#5CC2A7] dark:text-[#5CC2A7]"
                  >
                    Draft Email
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenReport('recruiter_contact', c.id, `${c.company} (${c.email})`)}
                    aria-label={`Report contact ${c.email}`}
                    className="text-xs text-[#5D625D] hover:text-red-600 p-1"
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                </div>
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
                      setEditChannel(m.channel ?? 'email');
                      setEditSubject(m.subject);
                      setEditBody(m.body);
                    }}
                    className="font-medium truncate block hover:underline text-left"
                  >
                    {m.subject}
                  </button>
                  <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                    {(m.channel ?? 'email') === 'linkedin_note' ? 'LinkedIn Note' : 'Email'} · {m.recipient} ·{' '}
                    {m.user_reported_sent ? 'You reported sending' : m.status.replace(/_/g, ' ')}
                    {m.fact_check?.passed === false ? ' · Blocked' : ''}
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

      {confirmGmailSendModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-lg w-full rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <h3 className="font-display text-lg font-bold">Review &amp; Confirm Gmail Send</h3>
            <div className="text-xs space-y-2 bg-[#F1F2EF] dark:bg-[#121312] p-4 rounded-xl">
              <p><span className="font-semibold">From:</span> {gmailSession.email || 'Your connected Gmail account'}</p>
              <p><span className="font-semibold">To:</span> {confirmGmailSendModal.msg.recipient}</p>
              <p><span className="font-semibold">Subject:</span> {confirmGmailSendModal.subject}</p>
              <div className="border-t border-[#DDE0DA] dark:border-[#30332F] pt-2 max-h-52 overflow-y-auto whitespace-pre-wrap leading-relaxed text-[#1B1D1B] dark:text-[#ECEDEA]">
                {confirmGmailSendModal.body}
              </div>
            </div>
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
              This will immediately send the email above from your connected Gmail account. Remember that PDF attachments are not automatically included here unless you attach them in Gmail Drafts.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                disabled={gmailBusy}
                onClick={() => setConfirmGmailSendModal(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={gmailBusy}
                onClick={() => void handleConfirmSendViaGmail()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] disabled:opacity-50"
              >
                {gmailBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>{gmailBusy ? 'Sending...' : 'Confirm & Send via Gmail'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
