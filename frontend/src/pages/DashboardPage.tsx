import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Video,
  Code2,
  Sparkles,
  FileText,
  PenTool,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  CodeProject,
  GeneratedPdfRecord,
  GoogleIntegration,
  MeetingSession,
  StructuredLectureNotes,
} from '@teaching-workspace/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest } from '../lib/api';

interface DashboardSummary {
  googleIntegration: GoogleIntegration | null;
  upcomingMeetings: MeetingSession[];
  activeMeetings: MeetingSession[];
  recentMeetings: MeetingSession[];
  recentNotes: StructuredLectureNotes[];
  savedPdfs: GeneratedPdfRecord[];
  recentCodeProjects: CodeProject[];
}

export const DashboardPage: React.FC = () => {
  const { firebaseUser, googleIntegration: authGoogleIntegration } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSummary = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<DashboardSummary>('/dashboard/summary');
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary();
  }, []);

  const integration = summary?.googleIntegration ?? authGoogleIntegration;
  const upcoming = summary?.upcomingMeetings ?? [];
  const active = summary?.activeMeetings ?? [];
  const recentNotes = summary?.recentNotes ?? [];
  const recentProjects = summary?.recentCodeProjects ?? [];
  const savedPdfs = summary?.savedPdfs ?? [];

  const quickAccess = [
    { to: '/classroom', label: 'Live Classroom', icon: Video },
    { to: '/code-studio', label: 'Code Studio', icon: Code2 },
    { to: '/notes', label: 'AI Notes', icon: Sparkles },
    { to: '/whiteboard', label: 'Whiteboard', icon: PenTool },
    { to: '/pdfs', label: 'PDFs', icon: FileText },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            TeachingWorkspace
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-500">
            Welcome back, {firebaseUser?.displayName?.split(' ')[0] || 'Teacher'}
            {firebaseUser?.email ? ` · ${firebaseUser.email}` : ''}
          </p>
        </div>
        <button
          onClick={fetchSummary}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-100 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/40 dark:bg-rose-950/20 dark:text-rose-600">
          {error}
        </div>
      )}

      {/* Google Workspace Status */}
      <div className="flex items-center gap-2 text-xs">
        {integration?.calendarConnected ? (
          <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />
        ) : (
          <AlertCircle className="h-3 w-3 text-amber-500 shrink-0" />
        )}
        <span className="text-slate-500 dark:text-slate-400">
          Google Workspace: {integration?.calendarConnected ? 'Connected' : 'Not connected'}
          {integration?.googleEmail ? ` (${integration.googleEmail})` : ''}
        </span>
        {!integration?.calendarConnected && (
          <Link to="/classroom" className="ml-2 text-indigo-600 hover:text-indigo-500 font-medium">
            Connect
          </Link>
        )}
      </div>

      {/* Quick Access */}
      <div className="flex flex-wrap gap-2">
        {quickAccess.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </Link>
          );
        })}
      </div>

      {/* Upcoming & Active Classes */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex items-center gap-2 mb-3">
          <Video className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Upcoming &amp; Active Classes
          </h2>
        </div>
        {loading ? (
          <p className="text-xs text-slate-500 py-4">Loading…</p>
        ) : active.length + upcoming.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No upcoming sessions.{' '}
            <Link to="/classroom" className="text-indigo-600 hover:text-indigo-500 font-medium">
              Sync calendar in Live Classroom
            </Link>
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {[...active, ...upcoming].map((m) => (
              <li key={m.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {m.title}
                    {m.status === 'live' && (
                      <span className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-600 dark:bg-emerald-950/20 dark:text-emerald-400">
                        Live
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {new Date(m.startTime).toLocaleString()}
                  </p>
                </div>
                <a
                  href={m.meetUri}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-slate-700"
                >
                  <Video className="h-3 w-3" />
                  Join
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Recent Notes & Code Projects */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent AI Notes
              </h2>
            </div>
            <Link to="/notes" className="text-xs text-indigo-600 hover:text-indigo-500 font-medium">
              View all
            </Link>
          </div>
          {loading ? (
            <p className="text-xs text-slate-500 py-3">Loading…</p>
          ) : recentNotes.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              No notes yet.{' '}
              <Link to="/notes" className="text-indigo-600 hover:text-indigo-500 font-medium">
                Generate from a lecture
              </Link>
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentNotes.slice(0, 5).map((note) => (
                <li key={note.id} className="py-2">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {note.lectureInfo.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {note.lectureInfo.subject} · {note.outputLanguage.toUpperCase()}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Code2 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent Code Projects
              </h2>
            </div>
            <Link to="/code-studio" className="text-xs text-indigo-600 hover:text-indigo-500 font-medium">
              Open
            </Link>
          </div>
          {loading ? (
            <p className="text-xs text-slate-500 py-3">Loading…</p>
          ) : recentProjects.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              No saved projects yet.{' '}
              <Link to="/code-studio" className="text-indigo-600 hover:text-indigo-500 font-medium">
                Create in Code Studio
              </Link>
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentProjects.slice(0, 5).map((proj) => (
                <li key={proj.id} className="py-2">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {proj.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {proj.files.length} file(s) · {proj.language}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Summary stats */}
      <div className="flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span>PDFs: {savedPdfs.length}</span>
        <span>Notes: {recentNotes.length}</span>
        <span>Projects: {recentProjects.length}</span>
      </div>
    </div>
  );
};
