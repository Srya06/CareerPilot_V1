import React, { useCallback, useEffect, useState } from 'react';
import type { ReportTargetType } from './types.ts';
import { api, setAccessToken, type MeResponse, type ProfileBundle } from './lib/api.ts';
import { getSupabaseClient, initSupabaseClient } from './lib/supabase.ts';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { ConversationalCompanion } from './components/ConversationalCompanion.tsx';
import { WorkspaceShell } from './components/Shell.tsx';
import { JobDetailView, JobsFeedView, PasteJobView } from './components/HomeAndJobs.tsx';
import { ApplicationDetailView, ApplicationsTrackerView } from './components/ApplicationsView.tsx';
import { OutreachView } from './components/OutreachView.tsx';
import { ProfileSettingsView, PublicInfoPage, ReportModal, ReportsView } from './components/ProfileReportsLegal.tsx';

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

  // Sync dark mode class on <html>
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

  const loadWorkspace = useCallback(async () => {
    const [meRes, profRes, appsRes, outRes] = await Promise.all([
      api.me(),
      api.getProfile(),
      api.listApplications().catch(() => ({ items: [], total: 0 })),
      api.listOutreach().catch(() => ({ items: [] })),
    ]);
    setMe(meRes);
    setProfileBundle(profRes);
    setAppsCount(appsRes.total);
    setReferralsCount(outRes.items.length);
    return meRes;
  }, []);

  const handleSupabaseSession = useCallback(
    async (accessToken: string) => {
      setBooting(true);
      try {
        setAccessToken(accessToken);
        await loadWorkspace();
        navigate('/app/home');
      } finally {
        setBooting(false);
      }
    },
    [loadWorkspace, navigate]
  );

  const handleDemoSignIn = useCallback(
    async (mode: 'seeded' | 'fresh', email?: string) => {
      setBooting(true);
      try {
        await api.demoAuth(mode, email);
        await loadWorkspace();
        navigate('/app/home');
      } finally {
        setBooting(false);
      }
    },
    [loadWorkspace, navigate]
  );

  // Check ?autostart=1 or active Supabase Auth session / OAuth callback on initial mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      void handleDemoSignIn('fresh');
      return;
    }

    let unsubscribe: (() => void) | undefined;

    void initSupabaseClient().then(async (sb) => {
      if (!sb) return;

      const { data: sessionData } = await sb.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) {
        setAccessToken(token);
        await loadWorkspace();
        const currentPath = window.location.pathname || '/';
        if (currentPath === '/' || currentPath === '/auth' || currentPath === '/auth/callback') {
          navigate('/app/home');
        }
      }

      const { data: listener } = sb.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_IN' && session?.access_token) {
          setAccessToken(session.access_token);
          void loadWorkspace().then(() => {
            navigate('/app/home');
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
  }, [handleDemoSignIn, loadWorkspace, navigate]);

  const handleSignOut = async () => {
    const sb = getSupabaseClient();
    if (sb) {
      await sb.auth.signOut();
    }
    setAccessToken(null);
    setMe(null);
    setProfileBundle(null);
    navigate('/');
  };

  // Public Info Routes
  if (path === '/privacy' || path === '/terms' || path === '/contact' || path === '/report-listing') {
    const page = path.slice(1) as 'privacy' | 'terms' | 'contact' | 'report-listing';
    return <PublicInfoPage page={page} onBack={() => navigate(me ? '/app/home' : '/')} />;
  }

  if (booting || path === '/auth/callback') {
    return (
      <div className="min-h-screen bg-[#FAFAF8] dark:bg-[#121312] flex items-center justify-center p-6">
        <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">Opening workspace...</p>
      </div>
    );
  }

  // Auth Gate or unauthenticated /app/* redirect
  if (path === '/auth' || (!me && path.startsWith('/app'))) {
    return (
      <AuthGate
        onDemoSignIn={handleDemoSignIn}
        onSupabaseSession={handleSupabaseSession}
        onBack={() => navigate('/')}
      />
    );
  }

  // Public Landing Page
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

  // Workspace Routes
  const openReport = (targetType: ReportTargetType, targetId: string, label: string) => {
    setReportTarget({ targetType, targetId, label });
  };

  const renderWorkspaceContent = () => {
    if (path === '/app/home' || path === '/app/onboarding') {
      return (
        <ConversationalCompanion
          me={me}
          bundle={profileBundle}
          navigate={navigate}
          onReloadWorkspace={async () => {
            await loadWorkspace();
          }}
          onOpenReport={openReport}
        />
      );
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
    if (path === '/app/outreach') {
      return <OutreachView onOpenReport={openReport} />;
    }
    if (path === '/app/reports') {
      return <ReportsView />;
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
    return (
      <ConversationalCompanion
        me={me}
        bundle={profileBundle}
        navigate={navigate}
        onReloadWorkspace={async () => {
          await loadWorkspace();
        }}
        onOpenReport={openReport}
      />
    );
  };

  return (
    <>
      <WorkspaceShell
        currentPath={path}
        navigate={navigate}
        userEmail={me.email}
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
