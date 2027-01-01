import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  Video,
  AlertCircle,
  CheckCircle2,
  Clock,
  Sparkles,
} from 'lucide-react';
import { useWorkspaceCache } from '../contexts/WorkspaceCacheContext';
import { useAuth } from '../contexts/AuthContext';

interface NotificationItem {
  id: string;
  title: string;
  description: string;
  tone: 'live' | 'warning' | 'info' | 'success';
  to: string;
}

export const NotificationsMenu: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [seenKey, setSeenKey] = useState<string>('');
  const menuRef = useRef<HTMLDivElement>(null);
  const { dashboardSummary } = useWorkspaceCache();
  const { googleIntegration } = useAuth();

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const notifications = useMemo<NotificationItem[]>(() => {
    const items: NotificationItem[] = [];

    for (const m of dashboardSummary?.activeMeetings ?? []) {
      items.push({
        id: `live-${m.id}`,
        title: `Live now: ${m.title}`,
        description: m.subject || 'Active classroom session',
        tone: 'live',
        to: '/classroom',
      });
    }

    for (const m of (dashboardSummary?.upcomingMeetings ?? []).slice(0, 2)) {
      items.push({
        id: `up-${m.id}`,
        title: `Upcoming: ${m.title}`,
        description: new Date(m.startTime).toLocaleString(),
        tone: 'info',
        to: '/classroom',
      });
    }

    for (const job of (dashboardSummary?.recentJobs ?? []).slice(0, 3)) {
      if (job.status === 'failed') {
        items.push({
          id: `job-${job.id}`,
          title: `Task failed: ${job.type.replace(/_/g, ' ')}`,
          description: job.lastError || 'Check AI Lecture Assistant for details.',
          tone: 'warning',
          to: '/notes',
        });
      } else if (job.status === 'completed') {
        items.push({
          id: `job-${job.id}`,
          title: `Completed: ${job.type.replace(/_/g, ' ')}`,
          description: new Date(job.updatedAt).toLocaleString(),
          tone: 'success',
          to: '/notes',
        });
      }
    }

    const integration = dashboardSummary?.googleIntegration ?? googleIntegration;
    if (!integration?.calendarConnected) {
      items.push({
        id: 'google-disconnected',
        title: 'Google Workspace not connected',
        description: 'Connect Calendar & Meet in Live Classroom to sync sessions.',
        tone: 'warning',
        to: '/settings',
      });
    }

    return items;
  }, [dashboardSummary, googleIntegration]);

  const currentKey = notifications.map((n) => n.id).join('|');
  const hasUnread = notifications.length > 0 && seenKey !== currentKey;

  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) setSeenKey(currentKey);
      return next;
    });
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={toggleOpen}
        aria-label="Notifications"
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
      >
        <Bell className="h-4 w-4" />
        {hasUnread && (
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-indigo-600 ring-2 ring-white dark:ring-slate-900" />
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 w-80 max-w-[90vw] overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl shadow-slate-900/10 dark:shadow-black/40">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-4 py-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Notifications
            </span>
            <span className="text-[11px] text-slate-400">{notifications.length}</span>
          </div>
          {notifications.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <Sparkles className="mx-auto h-5 w-5 text-slate-300 dark:text-slate-600 mb-2" />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                You are all caught up. No new alerts.
              </p>
            </div>
          ) : (
            <ul className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
              {notifications.map((n) => (
                <li key={n.id}>
                  <Link
                    to={n.to}
                    onClick={() => setOpen(false)}
                    className="flex items-start gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                  >
                    <div
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                        n.tone === 'live'
                          ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400'
                          : n.tone === 'warning'
                          ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400'
                          : n.tone === 'success'
                          ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {n.tone === 'live' ? (
                        <Video className="h-3.5 w-3.5" />
                      ) : n.tone === 'warning' ? (
                        <AlertCircle className="h-3.5 w-3.5" />
                      ) : n.tone === 'success' ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <Clock className="h-3.5 w-3.5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {n.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                        {n.description}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
