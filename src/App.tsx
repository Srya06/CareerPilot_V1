import React, { useCallback, useEffect, useState } from 'react';
import type { ReportTargetType } from './types.ts';
import { ApiError, api, getAccessToken, setAccessToken, type MeResponse, type ProfileBundle } from './lib/api.ts';
import { disconnectGmail } from './lib/gmail.ts';
import { getSupabaseClient, initSupabaseClient } from './lib/supabase.ts';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { SchemaSetupPanel } from './components/SchemaSetupPanel.tsx';
import { OnboardingFlow } from './components/OnboardingFlow.tsx';
import { WorkspaceShell } from './components/Shell.tsx';
import { HomeView, JobDetailView, JobsFeedView, PasteJobView } from './components/HomeAndJobs.tsx';
import { ApplicationDetailView, ApplicationsTrackerView } from './components/ApplicationsView.tsx';
import { OutreachView } from './components/OutreachView.tsx';
import { GrowthView } from './components/GrowthView.tsx';
import { CareerTwinView } from './components/os/CareerTwinView.tsx';
import { TrustAndNetworkView } from './components/os/TrustAndNetworkView.tsx';
import { AutopilotView } from './components/os/AutopilotView.tsx';
import { InterviewLabView } from './components/os/InterviewLabView.tsx';
import {
  AdminModerationView,
  ProfileSettingsView,
  PublicInfoPage,
  ReportModal,
  ReportsView,
} from './components/ProfileReportsLegal.tsx';

export default function App() {
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [profileBundle, setProfileBundle] = useState<ProfileBundle | null>(null);
  const [booting, setBooting] = useState<boolean>(false);
  const [reportTarget, setReportTarget] = useState<{
    targetType: ReportTargetType;
    targetId: string;
    label: string;
  } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  const navigate = useCallback((nextPath: string) => {
    const clean = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    window.history.pushState({}, '', clean);
    setPath(clean.split('?')[0]);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onPop = () => {
      setPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const [appsCount, setAppsCount] = useState<number>(0);
  const [referralsCount, setReferralsCount] = useState<number>(0);
  const [schemaSetupError, setSchemaSetupError] = useState<string | null>(null);
  const [checkingSchema, setCheckingSchema] = useState<boolean>(false);

  const loadWorkspace = useCallback(async () => {
    const [meRes, profRes, appsRes, outRes] = await Promise.all([
      api.me(),
      api.getProfile(),
      api.listApplications().catch(() => ({ items: [], total: 0 })),
      api.listOutreach().catch(() => ({ items: [] })),
    ]);
    setSchemaSetupError(null);
    setMe(meRes);
    setProfileBundle(profRes);
    setAppsCount(appsRes.total);
    setReferralsCount(outRes.items.length);
    return meRes;
  }, []);

  const captureWorkspaceError = useCallback((err: unknown): boolean => {
    if (err instanceof ApiError && (err.code === 'schema_not_initialized' || err.status === 503)) {
      setSchemaSetupError(err.message);
      return true;
    }
    return false;
  }, []);

  const handleRecheckDatabase = useCallback(async (): Promise<boolean> => {
    setCheckingSchema(true);
    try {
      const h = await api.health(true);
      if (h.supabase_schema_ready || h.status === 'ok') {
        setSchemaSetupError(null);
        if (getAccessToken()) {
          const meRes = await loadWorkspace();
          navigate(meRes.onboarded ? '/app/home' : '/app/onboarding');
        }
        return true;
      }
      setSchemaSetupError(
        h.detail || 'Supabase tables are still not initialized. Run supabase/schema.sql in SQL Editor and try again.'
      );
      return false;
    } catch (err) {
      setSchemaSetupError(err instanceof Error ? err.message : 'Unable to reach database.');
      return false;
    } finally {
      setCheckingSchema(false);
    }
  }, [loadWorkspace, navigate]);

  const handleSupabaseSession = useCallback(
    async (accessToken: string) => {
      setBooting(true);
      try {
        setAccessToken(accessToken);
        const meRes = await loadWorkspace();
        navigate(meRes.onboarded ? '/app/home' : '/app/onboarding');
      } catch (err) {
        if (!captureWorkspaceError(err)) {
          throw err;
        }
      } finally {
        setBooting(false);
      }
    },
    [captureWorkspaceError, loadWorkspace, navigate]
  );

  const handleDemoSignIn = useCallback(
    async (mode: 'seeded' | 'fresh', email?: string) => {
      setBooting(true);
      try {
        await api.demoAuth(mode, email);
        const meRes = await loadWorkspace();
        navigate(meRes.onboarded ? '/app/home' : '/app/onboarding');
      } catch (err) {
        if (!captureWorkspaceError(err)) {
          throw err;
        }
      } finally {
        setBooting(false);
      }
    },
    [captureWorkspaceError, loadWorkspace, navigate]
  );

  // Check ?autostart=1 (only if dev demo is enabled) or active Supabase session / OAuth callback
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      void api
        .authConfig()
        .then((cfg) => {
          if (cfg.demo_auth_enabled) {
            return handleDemoSignIn('fresh');
          }
          navigate('/auth');
          return undefined;
        })
        .catch(() => navigate('/auth'));
      return;
    }

    let unsubscribe: (() => void) | undefined;
    const isCallbackRoute = window.location.pathname === '/auth/callback';

    void initSupabaseClient().then(async (sb) => {
      if (!sb) {
        if (isCallbackRoute) {
          navigate('/auth');
        }
        return;
      }

      const { data: sessionData, error: sessionErr } = await sb.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) {
        setAccessToken(token);
        try {
          const meRes = await loadWorkspace();
          const currentPath = window.location.pathname || '/';
          if (currentPath === '/' || currentPath === '/auth' || currentPath === '/auth/callback') {
            navigate(meRes.onboarded ? '/app/home' : '/app/onboarding');
          }
        } catch (err) {
          captureWorkspaceError(err);
        }
      } else if (isCallbackRoute) {
        if (sessionErr || window.location.search.includes('error=') || window.location.hash.includes('error=')) {
          navigate('/auth');
        } else {
          // Allow brief OAuth exchange before recovering to /auth
          setTimeout(() => {
            if (window.location.pathname === '/auth/callback') {
              navigate('/auth');
            }
          }, 2200);
        }
      }

      const { data: listener } = sb.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_IN' && session?.access_token) {
          setAccessToken(session.access_token);
          void loadWorkspace()
            .then((meRes) => {
              navigate(meRes.onboarded ? '/app/home' : '/app/onboarding');
            })
            .catch((err) => {
              captureWorkspaceError(err);
            });
        } else if (event === 'TOKEN_REFRESHED' && session?.access_token) {
          setAccessToken(session.access_token);
        }
      });
      unsubscribe = () => listener.subscription.unsubscribe();
    });

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [captureWorkspaceError, handleDemoSignIn, loadWorkspace, navigate]);

  const handleSignOut = async () => {
    const sb = getSupabaseClient();
    if (sb) {
      await sb.auth.signOut();
    }
    await disconnectGmail();
    try {
      localStorage.removeItem('cp_cached_roadmap_v2');
    } catch {
      // ignore storage access errors
    }
    setAccessToken(null);
    setSchemaSetupError(null);
    setMe(null);
    setProfileBundle(null);
    navigate('/');
  };

  if (path === '/privacy' || path === '/terms' || path === '/contact' || path === '/report-listing') {
    const page = path.slice(1) as 'privacy' | 'terms' | 'contact' | 'report-listing';
    return <PublicInfoPage page={page} onBack={() => navigate(me ? '/app/home' : '/')} />;
  }

  if (schemaSetupError) {
    return (
      <SchemaSetupPanel
        detail={schemaSetupError}
        checking={checkingSchema}
        onRecheck={handleRecheckDatabase}
        onSignOut={getAccessToken() ? () => void handleSignOut() : undefined}
      />
    );
  }

  if (booting || path === '/auth/callback') {
    return (
      <div className="min-h-screen bg-[#FAFAF8] dark:bg-[#121312] flex items-center justify-center p-6">
        <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">Opening workspace...</p>
      </div>
    );
  }

  if (path === '/auth' || (!me && path.startsWith('/app'))) {
    return (
      <AuthGate
        onDemoSignIn={handleDemoSignIn}
        onSupabaseSession={handleSupabaseSession}
        onBack={() => navigate('/')}
      />
    );
  }

  if (!me || path === '/') {
    return (
      <LandingPage
        onGetStarted={() => navigate('/auth')}
        onQuickDemo={() => void handleDemoSignIn('fresh')}
        navigate={navigate}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
      />
    );
  }

  // Scripted, ordered Onboarding Wizard runs first before workspace home for non-onboarded users
  if (path === '/app/onboarding' || (!me.onboarded && (path === '/app/home' || path === '/app'))) {
    return (
      <OnboardingFlow
        initialStep={me.onboarding_step}
        initialEmail={me.email}
        onComplete={async () => {
          await loadWorkspace();
          navigate('/app/home');
        }}
      />
    );
  }

  const openReport = (targetType: ReportTargetType, targetId: string, label: string) => {
    setReportTarget({ targetType, targetId, label });
  };

  const renderWorkspaceContent = () => {
    if (path === '/app/home') {
      return <HomeView profileBundle={profileBundle} navigate={navigate} />;
    }
    if (path === '/app/jobs') {
      return <JobsFeedView navigate={navigate} onOpenReport={openReport} />;
    }
    if (path.startsWith('/app/jobs/')) {
      const jobId = path.replace('/app/jobs/', '');
      return <JobDetailView jobId={jobId} navigate={navigate} onOpenReport={openReport} />;
    }
    if (path === '/app/paste-job') {
      return <PasteJobView navigate={navigate} />;
    }
    if (path === '/app/applications') {
      return <ApplicationsTrackerView navigate={navigate} />;
    }
    if (path.startsWith('/app/applications/')) {
      const appId = path.replace('/app/applications/', '');
      return <ApplicationDetailView appId={appId} navigate={navigate} />;
    }
    if (path === '/app/outreach' || path === '/app/referrals') {
      return <OutreachView onOpenReport={openReport} />;
    }
    if (path === '/app/growth') {
      return <GrowthView navigate={navigate} />;
    }
    if (path === '/app/twin') {
      return <CareerTwinView navigate={navigate} />;
    }
    if (path === '/app/trust') {
      return <TrustAndNetworkView navigate={navigate} />;
    }
    if (path === '/app/autopilot') {
      return <AutopilotView navigate={navigate} />;
    }
    if (path === '/app/interview-lab') {
      return <InterviewLabView />;
    }
    if (path === '/app/reports') {
      return <ReportsView />;
    }
    if (path === '/app/admin/reports') {
      if (me.role !== 'admin') {
        return (
          <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-8 space-y-3">
            <h1 className="font-display text-xl font-bold">Page not found</h1>
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
              The requested page does not exist or is unavailable.
            </p>
            <button
              type="button"
              onClick={() => navigate('/app/home')}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
            >
              Return Home
            </button>
          </div>
        );
      }
      return <AdminModerationView />;
    }
    if (path.startsWith('/app/profile')) {
      return (
        <ProfileSettingsView
          bundle={profileBundle}
          navigate={navigate}
          onReload={async () => {
            await loadWorkspace();
          }}
          onAccountDeleted={() => {
            void disconnectGmail();
            setAccessToken(null);
            setMe(null);
            setProfileBundle(null);
            navigate('/');
          }}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
        />
      );
    }
    return <HomeView profileBundle={profileBundle} navigate={navigate} />;
  };

  return (
    <>
      <WorkspaceShell
        currentPath={path}
        navigate={navigate}
        userEmail={me.email}
        isAdmin={me.role === 'admin'}
        appsCount={appsCount}
        referralsCount={referralsCount}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        onSignOut={() => void handleSignOut()}
      >
        {renderWorkspaceContent()}
      </WorkspaceShell>
      <ReportModal target={reportTarget} onClose={() => setReportTarget(null)} />
    </>
  );
}
