import React, { useEffect, useState } from 'react';
import { CheckCircle2, MessageSquareText, Plus, ShieldCheck, Sparkles } from 'lucide-react';
import { api } from '../../lib/api.ts';
import type { InterviewDifficulty, InterviewLabSession } from '../../lib/interviewLab.ts';

export function InterviewLabView() {
  const [sessions, setSessions] = useState<InterviewLabSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [roleTitle, setRoleTitle] = useState('Software Engineer');
  const [company, setCompany] = useState('Target Company');
  const [difficulty, setDifficulty] = useState<InterviewDifficulty>('standard');
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSessions = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listInterviewLabSessions();
      setSessions(res.items);
      if (res.items.length > 0 && !activeSessionId) {
        setActiveSessionId(res.items[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Interview Intelligence Lab.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null;

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await api.createInterviewLabSession({
        role_title: roleTitle.trim() || 'Software Engineer',
        company: company.trim() || 'Target Company',
        difficulty,
      });
      setSessions((prev) => [res.session, ...prev]);
      setActiveSessionId(res.session.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start interview session.');
    } finally {
      setCreating(false);
    }
  };

  const handleEvaluate = async (questionId: string) => {
    if (!activeSession) return;
    const text = (draftAnswers[questionId] ?? activeSession.answers[questionId] ?? '').trim();
    if (!text) return;
    setEvaluatingId(questionId);
    setError(null);
    try {
      const res = await api.submitInterviewLabAnswer(activeSession.id, questionId, text);
      setSessions((prev) => prev.map((s) => (s.id === res.session.id ? res.session : s)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to evaluate answer.');
    } finally {
      setEvaluatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#1F6F5C] dark:text-[#5CC2A7]">
          CareerPilot OS
        </p>
        <h1 className="font-display text-2xl font-bold tracking-tight">Interview Intelligence Lab</h1>
        <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
          Non-repeating mock prompts anchored directly to your verified resume projects and evaluated with structured STAR+R feedback.
        </p>
      </div>

      <div className="rounded-xl border border-[#CBE4D8] dark:border-[#2C4B3F] bg-[#F2F9F5] dark:bg-[#192822] p-4 flex items-start gap-3 text-xs text-[#175949] dark:text-[#BFE7D8]">
        <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
        <span>
          <strong>Ethical scoring guarantee:</strong> Feedback focuses exclusively on technical concepts, structure, and evidence — never accent, filler words, or writing style penalties.
        </span>
      </div>

      {error && (
        <div className="rounded-xl border border-[#E5B8B4] dark:border-[#5D302D] bg-[#FBF1F0] dark:bg-[#2A1B1A] p-4 text-sm text-[#7C2D28] dark:text-[#F0ABA5]">
          {error}
        </div>
      )}

      {/* Session Builder */}
      <form
        onSubmit={(e) => void handleCreateSession(e)}
        className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
      >
        <label className="space-y-1 text-xs">
          <span className="font-medium text-[#5D625D] dark:text-[#A5AAA4]">Target Role</span>
          <input
            type="text"
            value={roleTitle}
            onChange={(e) => setRoleTitle(e.target.value)}
            className="w-full h-10 rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312] px-3 text-sm"
            placeholder="e.g. Backend Engineer"
          />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-medium text-[#5D625D] dark:text-[#A5AAA4]">Company</span>
          <input
            type="text"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            className="w-full h-10 rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312] px-3 text-sm"
            placeholder="e.g. Acme"
          />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-medium text-[#5D625D] dark:text-[#A5AAA4]">Difficulty</span>
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as InterviewDifficulty)}
            className="w-full h-10 rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312] px-3 text-sm"
          >
            <option value="foundation">Foundation</option>
            <option value="standard">Standard</option>
            <option value="stretch">Stretch</option>
          </select>
        </label>
        <button
          type="submit"
          disabled={creating}
          className="h-10 inline-flex items-center justify-center gap-1.5 px-4 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] hover:opacity-95 disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{creating ? 'Generating...' : 'New Mock Session'}</span>
        </button>
      </form>

      {loading ? (
        <div className="h-64 rounded-2xl bg-[#E7E4DC] dark:bg-[#272A27] animate-pulse" />
      ) : sessions.length === 0 ? (
        <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-10 text-center space-y-2">
          <MessageSquareText className="w-7 h-7 mx-auto text-[#1F6F5C] dark:text-[#5CC2A7]" />
          <p className="font-display font-bold text-base">Start your first grounded mock session</p>
          <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
            Questions pull directly from your confirmed projects and avoid repeating across sessions.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Session History */}
          <aside className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5D625D] dark:text-[#A5AAA4] px-1">
              Session History
            </p>
            {sessions.map((s) => {
              const selected = activeSession?.id === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveSessionId(s.id)}
                  className={`w-full text-left rounded-xl border p-3.5 space-y-1 transition-colors ${
                    selected
                      ? 'border-[#1F6F5C] bg-[#E9F4EF] dark:border-[#5CC2A7] dark:bg-[#1E332D]'
                      : 'border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] hover:border-[#1F6F5C]'
                  }`}
                >
                  <p className="text-xs font-bold truncate">{s.role_title}</p>
                  <p className="text-[11px] text-[#5D625D] dark:text-[#A5AAA4] truncate">
                    {s.company} · {s.difficulty}
                  </p>
                  <p className="font-mono text-[11px] text-[#1F6F5C] dark:text-[#5CC2A7]">
                    {s.average_score != null ? `Avg ${s.average_score}/100` : `${s.questions.length} prompts`}
                  </p>
                </button>
              );
            })}
          </aside>

          {/* Active Session Prompts */}
          <div className="lg:col-span-3 space-y-4">
            {activeSession &&
              activeSession.questions.map((q, idx) => {
                const evaluation = activeSession.evaluations[q.id];
                const currentText = draftAnswers[q.id] ?? activeSession.answers[q.id] ?? '';
                const busy = evaluatingId === q.id;
                return (
                  <article
                    key={q.id}
                    className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1F6F5C] dark:text-[#5CC2A7]">
                        Prompt {idx + 1} · {q.category.replace('_', ' ')}
                      </span>
                      {q.referenced_fact_title && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] bg-[#E9F4EF] text-[#175949] dark:bg-[#1E332D] dark:text-[#5CC2A7]">
                          <Sparkles className="w-3 h-3" />
                          <span>Resume Proof: {q.referenced_fact_title.slice(0, 42)}</span>
                        </span>
                      )}
                    </div>

                    <p className="text-sm font-semibold leading-relaxed">{q.question}</p>
                    <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                      What interviewers check: {q.what_they_test}
                    </p>

                    <textarea
                      rows={4}
                      value={currentText}
                      onChange={(e) =>
                        setDraftAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      placeholder="Write your structured STAR+R response here..."
                      className="w-full rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312] p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#1F6F5C]"
                    />

                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] text-[#5D625D] dark:text-[#A5AAA4]">
                        Target concepts: {q.target_concepts.join(' · ')}
                      </span>
                      <button
                        type="button"
                        disabled={busy || !currentText.trim()}
                        onClick={() => void handleEvaluate(q.id)}
                        className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] hover:opacity-95 disabled:opacity-40 shrink-0"
                      >
                        {busy ? 'Evaluating...' : 'Evaluate Answer'}
                      </button>
                    </div>

                    {evaluation && (
                      <div className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312] p-4 space-y-3 text-xs">
                        <div className="grid grid-cols-3 gap-3">
                          <div>
                            <p className="text-[#5D625D] dark:text-[#A5AAA4]">Overall</p>
                            <p className="font-mono tabular-nums text-lg font-bold text-[#1F6F5C] dark:text-[#5CC2A7]">
                              {evaluation.overall_score}/100
                            </p>
                          </div>
                          <div>
                            <p className="text-[#5D625D] dark:text-[#A5AAA4]">Technical Depth</p>
                            <p className="font-mono tabular-nums text-lg font-bold">
                              {evaluation.technical_accuracy_score}/100
                            </p>
                          </div>
                          <div>
                            <p className="text-[#5D625D] dark:text-[#A5AAA4]">Structure</p>
                            <p className="font-mono tabular-nums text-lg font-bold">
                              {evaluation.communication_score}/100
                            </p>
                          </div>
                        </div>

                        <p className="text-[#1B1D1B] dark:text-[#ECEDEA]">{evaluation.feedback}</p>

                        <div className="flex flex-wrap gap-1.5">
                          {(['situation', 'task', 'action', 'result', 'reflection'] as const).map((step) => {
                            const hit = evaluation.star_components_present.includes(step);
                            return (
                              <span
                                key={step}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] uppercase ${
                                  hit
                                    ? 'bg-[#E9F4EF] text-[#175949] dark:bg-[#1E332D] dark:text-[#5CC2A7]'
                                    : 'bg-[#EFECE5] text-[#5D625D] dark:bg-[#272A27] dark:text-[#A5AAA4]'
                                }`}
                              >
                                {hit && <CheckCircle2 className="w-3 h-3" />}
                                {step}
                              </span>
                            );
                          })}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <div>
                            <p className="font-semibold mb-1">Covered Concepts</p>
                            <p className="text-[#5D625D] dark:text-[#A5AAA4]">
                              {evaluation.covered_concepts.length > 0
                                ? evaluation.covered_concepts.join(', ')
                                : 'None detected yet'}
                            </p>
                          </div>
                          <div>
                            <p className="font-semibold mb-1">Missing Concepts</p>
                            <p className="text-[#5D625D] dark:text-[#A5AAA4]">
                              {evaluation.missing_concepts.length > 0
                                ? evaluation.missing_concepts.join(', ')
                                : 'All target concepts covered'}
                            </p>
                          </div>
                        </div>

                        <p className="pt-2 border-t border-[#E5E2DA] dark:border-[#30332F] text-[#5D625D] dark:text-[#A5AAA4]">
                          <strong>Improved outline:</strong> {evaluation.suggested_outline}
                        </p>
                      </div>
                    )}
                  </article>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
}
