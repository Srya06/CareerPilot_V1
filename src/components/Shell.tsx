import React from 'react';
import {
  Bot,
  Briefcase,
  ClipboardCheck,
  Flag,
  Home,
  Layers,
  LogOut,
  Mail,
  MessageSquareText,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sun,
  TrendingUp,
  User,
} from 'lucide-react';
import { OfflineWorkspaceBar } from './os/OfflineWorkspaceBar.tsx';

export type AppRoute =
  | '/'
  | '/auth'
  | '/privacy'
  | '/terms'
  | '/contact'
  | '/report-listing'
  | '/app/onboarding'
  | '/app/home'
  | '/app/jobs'
  | '/app/paste-job'
  | '/app/applications'
  | '/app/outreach'
  | '/app/referrals'
  | '/app/reports'
  | '/app/growth'
  | '/app/admin/reports'
  | '/app/profile'
  | '/app/twin'
  | '/app/trust'
  | '/app/autopilot'
  | '/app/interview-lab';

interface ShellProps {
  currentPath: string;
  navigate: (path: string) => void;
  userEmail: string | null;
  isAdmin?: boolean;
  appsCount?: number;
  referralsCount?: number;
  darkMode: boolean;
  onToggleDark: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

const BASE_NAV_ITEMS = [
  { path: '/app/home', label: 'Home', icon: Home },
  { path: '/app/applications', label: 'Applications', icon: ClipboardCheck },
  { path: '/app/outreach', label: 'Outreach', icon: Mail },
  { path: '/app/growth', label: 'Growth', icon: TrendingUp },
  { path: '/app/jobs', label: 'All Jobs', icon: Briefcase },
  { path: '/app/reports', label: 'Reports', icon: Flag },
  { path: '/app/profile', label: 'Profile', icon: User },
];

const OS_NAV_ITEMS = [
  { path: '/app/twin', label: 'Digital Twin', icon: Layers },
  { path: '/app/trust', label: 'Trust Index', icon: ShieldCheck },
  { path: '/app/autopilot', label: 'Autopilot', icon: Bot },
  { path: '/app/interview-lab', label: 'Interview Lab', icon: MessageSquareText },
];

export function WorkspaceShell({
  currentPath,
  navigate,
  userEmail,
  isAdmin = false,
  appsCount = 0,
  referralsCount = 0,
  darkMode,
  onToggleDark,
  onSignOut,
  children,
}: ShellProps) {
  const navItems = isAdmin
    ? [...BASE_NAV_ITEMS, { path: '/app/admin/reports', label: 'Moderation', icon: ShieldAlert }]
    : BASE_NAV_ITEMS;

  const isNavItemActive = (itemPath: string) => {
    if (itemPath === '/app/home') {
      return currentPath === '/app/home' || currentPath === '/app/onboarding';
    }
    if (itemPath === '/app/outreach') {
      return (
        currentPath === '/app/outreach' ||
        currentPath.startsWith('/app/outreach/') ||
        currentPath === '/app/referrals'
      );
    }
    return currentPath === itemPath || currentPath.startsWith(`${itemPath}/`);
  };

  const activeTitle =
    [...navItems, ...OS_NAV_ITEMS].find((item) => isNavItemActive(item.path))?.label ?? 'Workspace';

  const MOBILE_NAV = [
    { path: '/app/home', label: 'Home', icon: Home, count: 0 },
    { path: '/app/jobs', label: 'Jobs', icon: Briefcase, count: 0 },
    { path: '/app/applications', label: 'Apps', icon: ClipboardCheck, count: appsCount },
    { path: '/app/outreach', label: 'Outreach', icon: Mail, count: referralsCount },
    { path: '/app/growth', label: 'Growth', icon: TrendingUp, count: 0 },
    { path: '/app/profile', label: 'Profile', icon: User, count: 0 },
  ];

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1B1D1B] dark:bg-[#121312] dark:text-[#ECEDEA] flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 border-r border-[#E5E2DA] dark:border-[#30332F] bg-[#F2F0EB] dark:bg-[#1C1E1C]">
        <div className="px-5 py-5 border-b border-[#E5E2DA] dark:border-[#30332F]">
          <button
            type="button"
            onClick={() => navigate('/app/home')}
            className="text-left font-display text-base font-bold tracking-tight text-[#1B1D1B] dark:text-[#ECEDEA] whitespace-nowrap"
          >
            CareerPilot
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isNavItemActive(item.path);
            const badge =
              item.path === '/app/applications'
                ? appsCount
                : item.path === '/app/outreach'
                  ? referralsCount
                  : 0;
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F6F5C] ${
                  active
                    ? 'bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]'
                    : 'text-[#5D625D] dark:text-[#A5AAA4] hover:bg-[#E7E4DC] dark:hover:bg-[#272A27] hover:text-[#1B1D1B] dark:hover:text-[#ECEDEA]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {badge > 0 && (
                  <span
                    className={`font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded-full ${
                      active
                        ? 'bg-white/20 text-white dark:bg-[#121312]/20 dark:text-[#121312]'
                        : 'bg-[#1B1D1B] text-white dark:bg-[#ECEDEA] dark:text-[#121312]'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-[#E5E2DA] dark:border-[#30332F] space-y-1">
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#7A7E78] dark:text-[#7D837C]">
              OS Labs
            </p>
            {OS_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isNavItemActive(item.path);
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigate(item.path)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F6F5C] ${
                    active
                      ? 'bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]'
                      : 'text-[#5D625D] dark:text-[#A5AAA4] hover:bg-[#E7E4DC] dark:hover:bg-[#272A27] hover:text-[#1B1D1B] dark:hover:text-[#ECEDEA]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <div className="p-4 border-t border-[#E5E2DA] dark:border-[#30332F] space-y-3">
          {userEmail && !userEmail.endsWith('@guest.local') && (
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4] truncate" title={userEmail}>
              {userEmail}
            </p>
          )}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onToggleDark}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border border-[#E5E2DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312] text-[#1B1D1B] dark:text-[#ECEDEA] hover:border-[#1F6F5C] dark:hover:border-[#5CC2A7]"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{darkMode ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] hover:text-[#1B1D1B] dark:hover:text-[#ECEDEA]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-60 flex flex-col min-h-screen">
        <header className="flex sticky top-0 z-20 bg-[#FAF9F6]/95 dark:bg-[#121312]/95 backdrop-blur-sm border-b border-[#E5E2DA] dark:border-[#30332F] px-4 md:px-8 h-14 items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="md:hidden font-display font-bold text-sm text-[#1B1D1B] dark:text-[#ECEDEA] whitespace-nowrap">
              {activeTitle}
            </span>
            <span className="hidden md:inline font-display font-semibold text-base text-[#1B1D1B] dark:text-[#ECEDEA] truncate">
              {activeTitle}
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <OfflineWorkspaceBar />
            <button
              type="button"
              onClick={onToggleDark}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="md:hidden p-2 rounded-lg border border-[#E5E2DA] dark:border-[#30332F] text-[#1B1D1B] dark:text-[#ECEDEA]"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => navigate('/app/jobs')}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] hover:opacity-95 whitespace-nowrap shrink-0"
            >
              Find Jobs
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 md:px-8 py-4 md:py-6 pb-24 md:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-2.5 inset-x-3 z-30 rounded-[28px] bg-white/95 dark:bg-[#1C1E1C]/95 backdrop-blur-md border border-[#E5E2DA] dark:border-[#30332F] shadow-lg flex items-center justify-around h-15 px-2"
      >
        {MOBILE_NAV.map((item) => {
          const Icon = item.icon;
          const active = isNavItemActive(item.path);
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => navigate(item.path)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center min-w-[46px] min-h-[44px] px-1.5 rounded-2xl text-[10px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F6F5C] ${
                active
                  ? 'text-[#1B1D1B] dark:text-[#5CC2A7] font-semibold'
                  : 'text-[#7A7E78] dark:text-[#A5AAA4]'
              }`}
            >
              <div className="relative">
                <Icon className="w-4.5 h-4.5 mb-0.5" aria-hidden="true" />
                {item.count > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#1B1D1B] dark:bg-[#5CC2A7] text-white dark:text-[#121312] text-[10px] font-bold flex items-center justify-center leading-none">
                    {item.count}
                  </span>
                )}
              </div>
              <span className="whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
