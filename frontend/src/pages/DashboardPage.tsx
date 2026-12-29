import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Video,
  Code2,
  Sparkles,
  FileText,
  Share2,
  ExternalLink,
  Calendar,
  HardDrive,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import {
  CodeProject,
  GeneratedPdfRecord,
  GoogleIntegration,
  MeetingSession,
  SharedDocument,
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
  sharedDocuments: SharedDocument[];
}

export const DashboardPage: React.FC = () => {
  const { firebaseUser, googleIntegration } = useAuth();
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
      setError(err instanceof Error ? err.message : 'Failed to load dashboard summary.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary();
  }, []);

  const integration = summary?.googleIntegration ?? googleIntegration;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Welcome & Account Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Welcome back, {firebaseUser?.displayName?.split(' ')[0] || 'Teacher'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Signed in as <span className="font-medium">{firebaseUser?.email}</span>. Manage your live lectures, code demos, and automated notes.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={fetchSummary}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link
            to="/classroom"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Video className="h-3.5 w-3.5" />
            Live Classroom
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Integration Status Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Google Calendar &amp; Meet
            </span>
            <Calendar className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            {integration?.calendarConnected ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Connected
                </span>
              </>
            ) : (
              <>
                <AlertCircle className="h-4 w-4 text-amber-500" />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Connect in Classroom
                </span>
              </>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
            {integration?.googleEmail || firebaseUser?.email}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Google Drive Backup
            </span>
            <HardDrive className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            {integration?.driveConnected ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Ready
                </span>
              </>
            ) : (
              <>
                <AlertCircle className="h-4 w-4 text-slate-400" />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Not Linked
                </span>
              </>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Optional PDF Drive sync
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Generated PDFs
            </span>
            <FileText className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {summary?.savedPdfs.length ?? 0}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Academic A4 lecture notes
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Code Studio Projects
            </span>
            <Code2 className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {summary?.recentCodeProjects.length ?? 0}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Saved lecture programs
          </p>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Upcoming & Active Lectures */}
        <section className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Upcoming &amp; Active Google Meet Lectures
            </h2>
            <Link
              to="/classroom"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-500"
            >
              Manage Classroom →
            </Link>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500 py-6">Loading sessions...</p>
          ) : (summary?.activeMeetings.length || 0) + (summary?.upcomingMeetings.length || 0) === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center">
              <Video className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                No upcoming Google Meet sessions synced yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Connect your Google Calendar in Live Classroom to import your scheduled Google Meet lectures.
              </p>
              <Link
                to="/classroom"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Open Live Classroom
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {[...(summary?.activeMeetings || []), ...(summary?.upcomingMeetings || [])].map(
                (meeting) => (
                  <div
                    key={meeting.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3.5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {meeting.title}
                        </span>
                        {meeting.status === 'live' && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                            Live
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {new Date(meeting.startTime).toLocaleString()}
                      </p>
                    </div>
                    <a
                      href={meeting.meetUri}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 self-start sm:self-auto"
                    >
                      Launch Meet
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )
              )}
            </div>
          )}
        </section>

        {/* Quick Workspace Actions */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Quick Workspace Tools
          </h2>
          <Link
            to="/code-studio"
            className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
          >
            <Code2 className="h-5 w-5 text-indigo-600" />
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Open Code Studio
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                C, C++, Python, Java, JS, TS
              </div>
            </div>
          </Link>
          <Link
            to="/notes"
            className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
          >
            <Sparkles className="h-5 w-5 text-indigo-600" />
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                AI Lecture Notes
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Transcript → Gemini Notes → PDF
              </div>
            </div>
          </Link>
          <Link
            to="/sharing"
            className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
          >
            <Share2 className="h-5 w-5 text-indigo-600" />
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Student Sharing Links
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {summary?.sharedDocuments.length ?? 0} active links
              </div>
            </div>
          </Link>
        </section>
      </div>

      {/* Recent Notes & Code Projects */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent AI Lecture Notes
            </h2>
            <Link to="/notes" className="text-xs font-medium text-indigo-600">
              View all →
            </Link>
          </div>
          {summary?.recentNotes.length ? (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {summary.recentNotes.slice(0, 5).map((note) => (
                <li key={note.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {note.lectureInfo.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {note.lectureInfo.subject} • {note.lectureInfo.date}
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    {note.outputLanguage.toUpperCase()}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              No AI lecture notes generated yet. Notes appear here automatically after a Meet lecture transcript is processed.
            </p>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent Code Projects
            </h2>
            <Link to="/code-studio" className="text-xs font-medium text-indigo-600">
              Open Studio →
            </Link>
          </div>
          {summary?.recentCodeProjects.length ? (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {summary.recentCodeProjects.slice(0, 5).map((proj) => (
                <li key={proj.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {proj.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {proj.files.length} file(s) • Updated{' '}
                      {new Date(proj.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span className="rounded-full bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 uppercase">
                    {proj.language}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              No saved code projects yet. Create and run programs in Code Studio.
            </p>
          )}
        </section>
      </div>
    </div>
  );
};
