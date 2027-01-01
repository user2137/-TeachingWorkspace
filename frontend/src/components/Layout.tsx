import React, { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  PenTool,
  Code2,
  Sparkles,
  LogOut,
  Moon,
  Sun,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  GraduationCap,
} from 'lucide-react';
import { GlobalSearch } from './GlobalSearch';
import { NotificationsMenu } from './NotificationsMenu';
import { useAuth } from '../contexts/AuthContext';

interface NavItem {
  to: string;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const workspaceToolItems: NavItem[] = [
  { to: '/whiteboard', label: 'Interactive Whiteboard', icon: PenTool },
  { to: '/code-studio', label: 'Code Studio', icon: Code2 },
  { to: '/notes', label: 'AI Lecture Assistant', icon: Sparkles },
];

export const Layout: React.FC = () => {
  const { firebaseUser, userRecord, isAuthBypassed, theme, toggleTheme, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tw_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem('tw_sidebar_collapsed', String(collapsed));
    } catch {
      // Ignore storage quota issues
    }
  }, [collapsed]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const displayName = firebaseUser?.displayName || userRecord?.displayName || 'Teacher';
  const displayEmail = firebaseUser?.email || userRecord?.email || 'teacher@workspace.local';
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('') || 'T';

  const renderNavLink = (item: NavItem, isCollapsed: boolean) => {
    const Icon = item.icon;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        title={isCollapsed ? item.label : undefined}
        onClick={() => setMobileOpen(false)}
        className={({ isActive }) =>
          `group flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-all ${
            isCollapsed ? 'justify-center px-2' : ''
          } ${
            isActive
              ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-950/40'
              : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
          }`
        }
      >
        <Icon className="h-4 w-4 shrink-0" />
        {!isCollapsed && <span className="truncate">{item.label}</span>}
      </NavLink>
    );
  };

  const renderSidebar = (isCollapsed: boolean) => (
    <div className="flex h-full flex-col bg-[#0b1120] text-slate-100 border-r border-slate-800/80">
      {/* Brand header */}
      <div
        className={`flex h-16 shrink-0 items-center border-b border-slate-800/80 ${
          isCollapsed ? 'justify-center px-2' : 'gap-3 px-4'
        }`}
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-950/60">
          <GraduationCap className="h-5 w-5" />
        </div>
        {!isCollapsed && (
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold tracking-tight text-white">
              AI Teaching
            </div>
            <div className="truncate text-[10px] font-medium uppercase tracking-widest text-indigo-300/80">
              Single Workspace
            </div>
          </div>
        )}
      </div>

      {/* Scrollable navigation */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
        <div className="border-t border-slate-800/80 pt-4 space-y-1">
          {!isCollapsed && (
            <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              Tools
            </div>
          )}
          {workspaceToolItems.map((item) => renderNavLink(item, isCollapsed))}
        </div>
      </nav>

      {/* Bottom teacher badge */}
      <div className="shrink-0 border-t border-slate-800/80 p-3">
        <div
          className={`flex items-center rounded-xl bg-white/[0.04] border border-white/[0.06] ${
            isCollapsed ? 'justify-center p-1.5' : 'gap-2.5 p-2'
          }`}
        >
          {firebaseUser?.photoURL ? (
            <img
              src={firebaseUser.photoURL}
              alt={displayName}
              className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-indigo-500/40"
            />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-xs font-bold text-indigo-300 ring-1 ring-indigo-500/40">
              {initials}
            </div>
          )}
          {!isCollapsed && (
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-white">{displayName}</div>
              <div className="truncate text-[10px] text-slate-400">
                {isAuthBypassed ? 'Dev preview mode' : 'Teacher Account'}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 dark:bg-[#090d16]">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden shrink-0 transition-[width] duration-200 ease-in-out lg:block ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebar(collapsed)}
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative flex w-72 max-w-[85vw] flex-col">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-4 z-10 rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
            {renderSidebar(false)}
          </div>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Professional top navigation bar */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-slate-950/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-white/80 dark:supports-[backdrop-filter]:bg-slate-950/80 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {/* Mobile menu toggle */}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Desktop collapse toggle */}
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors lg:flex"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            {/* Global Search */}
            <GlobalSearch />
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notifications */}
            <NotificationsMenu />

            {/* Teacher profile menu */}
<div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                aria-label="Teacher profile menu"
                className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-1.5 pr-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {firebaseUser?.photoURL ? (
                  <img
                    src={firebaseUser.photoURL}
                    alt={displayName}
                    className="h-6 w-6 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                    {initials}
                  </div>
                )}
                <span className="hidden max-w-[120px] truncate text-xs font-medium text-slate-700 dark:text-slate-200 md:inline">
                  {displayName}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-11 z-50 w-60 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl shadow-slate-900/10 dark:shadow-black/40">
                  <div className="border-b border-slate-100 dark:border-slate-800 px-4 py-3">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {displayName}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {isAuthBypassed ? 'Auth bypassed (Dev)' : displayEmail}
                    </p>
                  </div>
                  <div className="p-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        toggleTheme();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      {theme === 'dark' ? (
                        <Sun className="h-3.5 w-3.5 text-slate-400" />
                      ) : (
                        <Moon className="h-3.5 w-3.5 text-slate-400" />
                      )}
                      {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
                    </button>
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        signOut();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main scrollable page viewport */}
        <main className="flex-1 overflow-hidden">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
