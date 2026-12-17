import React, { useEffect, useState } from 'react';
import { ArrowLeft, Loader2, LogIn, Shield, Sparkles, UserPlus } from 'lucide-react';
import { getSupabaseClient, initSupabaseClient } from '../lib/supabase.ts';

interface AuthGateProps {
  onDemoSignIn: (mode: 'seeded' | 'fresh', email?: string) => Promise<void>;
  onSupabaseSession: (accessToken: string) => Promise<void>;
  onBack: () => void;
}

export function AuthGate({ onDemoSignIn, onSupabaseSession, onBack }: AuthGateProps) {
  const [supabaseReady, setSupabaseReady] = useState<boolean>(() => Boolean(getSupabaseClient()));
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [loading, setLoading] = useState<'seeded' | 'fresh' | 'google' | 'password' | null>(null);
  const [demoEmail, setDemoEmail] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void initSupabaseClient().then((sb) => {
      setSupabaseReady(Boolean(sb));
    });
  }, []);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sb = await initSupabaseClient();
    if (!sb) return;
    setError(null);
    setNotice(null);
    setLoading('password');
    try {
      if (authMode === 'signin') {
        const { data, error: signErr } = await sb.auth.signInWithPassword({
          email: authEmail.trim(),
          password: authPassword,
        });
        if (signErr) throw signErr;
        if (data.session?.access_token) {
          await onSupabaseSession(data.session.access_token);
        }
      } else {
        const { data, error: signUpErr } = await sb.auth.signUp({
          email: authEmail.trim(),
          password: authPassword,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (signUpErr) throw signUpErr;
        if (data.session?.access_token) {
          await onSupabaseSession(data.session.access_token);
        } else {
          setNotice('Confirmation email sent. Open the link in your inbox, then sign in.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(null);
    }
  };

  const handleGoogleSignIn = async () => {
    const sb = await initSupabaseClient();
    if (!sb) return;
    setError(null);
    setNotice(null);
    setLoading('google');
    try {
      const { error: authErr } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (authErr) throw authErr;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
      setLoading(null);
    }
  };

  const handleDemo = async (mode: 'seeded' | 'fresh') => {
    setError(null);
    setNotice(null);
    setLoading(mode);
    try {
      await onDemoSignIn(mode, demoEmail.trim() || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start session.');
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAF8] dark:bg-[#121312] text-[#1B1D1B] dark:text-[#ECEDEA] flex flex-col justify-center px-4 py-12">
      <div className="max-w-md w-full mx-auto space-y-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-[#5D625D] dark:text-[#A5AAA4] hover:text-[#1B1D1B] dark:hover:text-[#ECEDEA]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to overview</span>
        </button>

        <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-bold tracking-tight">
              Open your career workspace
            </h1>
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
              For students and freshers in India aged 18+. Sign in or launch an instant workspace.
            </p>
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200">
              {error}
            </div>
          )}

          {notice && (
            <div className="rounded-xl border border-[#1F6F5C]/40 bg-[#1F6F5C]/10 px-4 py-3 text-sm text-[#1F6F5C] dark:text-[#5CC2A7]">
              {notice}
            </div>
          )}

          {supabaseReady && (
            <div className="space-y-4">
              <div className="flex gap-1 p-1 rounded-xl bg-[#F1F2EF] dark:bg-[#121312] border border-[#DDE0DA] dark:border-[#30332F]">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signin');
                    setError(null);
                  }}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold ${
                    authMode === 'signin'
                      ? 'bg-white dark:bg-[#1C1E1C] text-[#1B1D1B] dark:text-[#ECEDEA] shadow-sm'
                      : 'text-[#5D625D] dark:text-[#A5AAA4]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setError(null);
                  }}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold ${
                    authMode === 'signup'
                      ? 'bg-white dark:bg-[#1C1E1C] text-[#1B1D1B] dark:text-[#ECEDEA] shadow-sm'
                      : 'text-[#5D625D] dark:text-[#A5AAA4]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <form onSubmit={handlePasswordSubmit} className="space-y-3">
                <div>
                  <label htmlFor="auth-email" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                    Email address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="you@college.edu.in"
                    className="w-full px-3.5 py-2.5 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312] focus:outline-none focus:ring-2 focus:ring-[#1F6F5C] dark:focus:ring-[#5CC2A7]"
                  />
                </div>
                <div>
                  <label htmlFor="auth-password" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                    Password
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3.5 py-2.5 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312] focus:outline-none focus:ring-2 focus:ring-[#1F6F5C] dark:focus:ring-[#5CC2A7]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading !== null}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] hover:opacity-95"
                >
                  {loading === 'password' ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                  <span>{authMode === 'signin' ? 'Sign In with Email' : 'Create Account'}</span>
                </button>
              </form>

              <button
                type="button"
                disabled={loading !== null}
                onClick={handleGoogleSignIn}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312] hover:border-[#1F6F5C] dark:hover:border-[#5CC2A7]"
              >
                {loading === 'google' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
                <span>Continue with Google</span>
              </button>
            </div>
          )}

          <div className={supabaseReady ? 'border-t border-[#DDE0DA] dark:border-[#30332F] pt-5 space-y-3' : 'space-y-3'}>
            <label htmlFor="fresh-email" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4]">
              Or continue without signing in
            </label>
            <input
              id="fresh-email"
              type="email"
              value={demoEmail}
              onChange={(e) => setDemoEmail(e.target.value)}
              placeholder="Your email (optional)"
              className="w-full px-3.5 py-2.5 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312] focus:outline-none focus:ring-2 focus:ring-[#1F6F5C] dark:focus:ring-[#5CC2A7]"
            />
            <button
              type="button"
              disabled={loading !== null}
              onClick={() => handleDemo('fresh')}
              className={`w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold ${
                supabaseReady
                  ? 'border border-[#1F6F5C] dark:border-[#5CC2A7] text-[#1F6F5C] dark:text-[#5CC2A7] hover:bg-[#1F6F5C]/5'
                  : 'bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] hover:opacity-95'
              }`}
            >
              {loading === 'fresh' ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
              <span>Start Conversational Setup</span>
            </button>
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4] text-center">
              Ask preferences, upload your PDF resume, and scrape real live internet openings.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
