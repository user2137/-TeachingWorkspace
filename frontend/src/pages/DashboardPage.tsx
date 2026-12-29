import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Video,
  Code2,
  Sparkles,
  FileText,
  PenTool,
  RefreshCw,
  Calendar,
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
    { to: '/notes', label: 'AI Lecture Notes', icon: Sparkles },
    { to: '/whiteboard', label: 'Whiteboard', icon: PenTool },
    { to: '/pdfs', label: 'My PDFs', icon: FileText },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            TeachingWorkspace
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            Welcome back, {firebaseUser?.displayName?.split(' ')[0] || 'Teacher'}
            {firebaseUser?.email ? ` · ${firebaseUser.email}` : ''}
          </p>
        </div>
        <button
          onClick={fetchSummary}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Google Workspace Status */}
      <div className="flex items-center gap-2 text-xs">
        {integration?.calendarConnected ? (
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
        ) : (
          <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
        )}
        <span className="text-slate-600 dark:text-slate-400">
          Google Workspace: {integration?.calendarConnected ? 'Connected' : 'Not connected'}
          {integration?.googleEmail ? ` (${integration.googleEmail})` : ''}
        </span>
        {!integration?.calendarConnected && (
          <Link to="/classroom" className="text-indigo-600 hover:text-indigo-500">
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
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </Link>
          );
        })}
      </div>

      {/* Main Workspace: Upcoming / Active Classes */}
      <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
          Upcoming &amp; Active Classes
        </h2>
        {loading ? (
          <p className="text-xs text-slate-500 py-4">Loading...</p>
        ) : active.length + upcoming.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No upcoming Google Meet sessions.{' '}
            <Link to="/classroom" className="text-indigo-600 hover:text-indigo-500">
              Sync calendar in Live Classroom
            </Link>
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {[...active, ...upcoming].map((m) => (
              <li key={m.id} className="py-2 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {m.title}
                    {m.status === 'live' && (
                      <span className="ml-2 text-[11px] font-medium text-emerald-600">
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
                  className="shrink-0 inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  <Video className="h-3 w-3" />
                  Join
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Recent Lecture Notes & Code Projects */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Lecture Notes
            </h2>
            <Link to="/notes" className="text-xs text-indigo-600 hover:text-indigo-500">
              View all
            </Link>
          </div>
          {loading ? (
            <p className="text-xs text-slate-500 py-3">Loading...</p>
          ) : recentNotes.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              No notes generated yet.{' '}
              <Link to="/notes" className="text-indigo-600 hover:text-indigo-500">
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

        <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Code Projects
            </h2>
            <Link to="/code-studio" className="text-xs text-indigo-600 hover:text-indigo-500">
              Open
            </Link>
          </div>
          {loading ? (
            <p className="text-xs text-slate-500 py-3">Loading...</p>
          ) : recentProjects.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              No saved projects yet.{' '}
              <Link to="/code-studio" className="text-indigo-600 hover:text-indigo-500">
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
                    {proj.files.length} file(s) · {proj.language} ·{' '}
                    {new Date(proj.updatedAt).toLocaleDateString()}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Summary stats (real data only) */}
      <div className="flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span>PDFs: {savedPdfs.length}</span>
        <span>Notes: {recentNotes.length}</span>
        <span>Projects: {recentProjects.length}</span>
      </div>
    </div>
  );
};