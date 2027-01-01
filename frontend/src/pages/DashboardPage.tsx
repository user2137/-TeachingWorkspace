import React, { useEffect } from 'react';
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
  Users,
  BookOpen,
  CalendarDays,
  Clock,
  CheckCheck,
  Mic,
  Activity,
  ArrowUpRight,
  ClipboardCheck,
  PlayCircle,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspaceCache } from '../contexts/WorkspaceCacheContext';
import { Skeleton } from '../components/ui/Skeleton';

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffMin = Math.round((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(iso).toLocaleDateString();
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '—';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}h ${remMins}m`;
  }
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export const DashboardPage: React.FC = () => {
  const { firebaseUser, userRecord, googleIntegration: authGoogleIntegration } = useAuth();
  const {
    dashboardSummary: summary,
    dashboardLoaded,
    dashboardLoading,
    dashboardError: error,
    loadDashboard,
  } = useWorkspaceCache();

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  const loading = dashboardLoading && !dashboardLoaded;
  const fetchSummary = () => loadDashboard(true);

  const integration = summary?.googleIntegration ?? authGoogleIntegration;
  const stats = summary?.stats;
  const active = summary?.activeMeetings ?? [];
  const todaysClasses = summary?.todaysClasses ?? [];
  const upcoming = summary?.upcomingMeetings ?? [];
  const recentNotes = summary?.recentNotes ?? [];
  const recentRecordings = summary?.recentRecordings ?? [];
  const recentProjects = summary?.recentCodeProjects ?? [];
  const savedPdfs = summary?.savedPdfs ?? [];
  const attendanceOverview = summary?.attendanceOverview;
  const recentActivity = summary?.recentActivity ?? [];

  const firstName =
    firebaseUser?.displayName?.split(' ')[0] ||
    userRecord?.displayName?.split(' ')[0] ||
    'Teacher';

  const todayFormatted = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const kpiCards = [
    {
      label: 'Enrolled Students',
      value: stats?.totalStudents ?? 0,
      hint: attendanceOverview?.uniqueStudentsAttended
        ? `${attendanceOverview.uniqueStudentsAttended} attended`
        : 'From roster & attendance',
      icon: Users,
      accent: 'bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400',
      to: '/students',
    },
    {
      label: 'Courses & Subjects',
      value: stats?.totalCourses ?? 0,
      hint: 'Active subjects',
      icon: BookOpen,
      accent: 'bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-400',
      to: '/courses',
    },
    {
      label: "Today's Classes",
      value: stats?.todaysClassesCount ?? todaysClasses.length,
      hint:
        (stats?.activeClassesCount ?? active.length) > 0
          ? `${stats?.activeClassesCount ?? active.length} live now`
          : 'Scheduled for today',
      icon: CalendarDays,
      accent: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400',
      to: '/calendar',
    },
    {
      label: 'Upcoming Classes',
      value: stats?.upcomingClassesCount ?? upcoming.length,
      hint: 'Next scheduled sessions',
      icon: Video,
      accent: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400',
      to: '/classroom',
    },
    {
      label: 'Completed Lectures',
      value: stats?.completedLecturesCount ?? 0,
      hint: `${recentNotes.length} AI notes saved`,
      icon: CheckCheck,
      accent: 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400',
      to: '/lectures',
    },
    {
      label: 'Total Lecture Hours',
      value: `${stats?.totalLectureHours ?? 0}h`,
      hint: `${recentRecordings.length} recording(s)`,
      icon: Clock,
      accent: 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400',
      to: '/analytics',
    },
  ];

  const quickActions = [
    { to: '/classroom', label: 'Live Classroom', icon: Video, desc: 'Host or join' },
    { to: '/notes', label: 'AI Assistant', icon: Sparkles, desc: 'Notes & transcripts' },
    { to: '/whiteboard', label: 'Whiteboard', icon: PenTool, desc: 'Interactive canvas' },
    { to: '/pdfs', label: 'Resources', icon: FileText, desc: `${savedPdfs.length} PDF(s)` },
    { to: '/code-studio', label: 'Code Studio', icon: Code2, desc: `${recentProjects.length} project(s)` },
    { to: '/attendance', label: 'Attendance', icon: ClipboardCheck, desc: 'Logs & exports' },
  ];

  const maxSessionAttendees = Math.max(
    1,
    ...(attendanceOverview?.recentSessions.map((s) => s.studentCount) ?? [1])
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      {/* Hero Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
              Welcome back, {firstName}
            </h1>
            {active.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {active.length} Live Now
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {todayFormatted}
            <span className="mx-2 text-slate-300 dark:text-slate-700">·</span>
            {integration?.calendarConnected ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Google Workspace connected
                {integration.googleEmail ? ` (${integration.googleEmail})` : ''}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                <AlertCircle className="h-3.5 w-3.5" />
                Google Workspace not connected ·{' '}
                <Link to="/settings" className="underline hover:text-amber-700 dark:hover:text-amber-300">
                  Connect
                </Link>
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={fetchSummary}
            disabled={dashboardLoading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${dashboardLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link
            to="/classroom"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 hover:from-indigo-700 hover:to-violet-700 transition-all"
          >
            <Video className="h-4 w-4" />
            Start Live Class
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs text-rose-800 dark:text-rose-300"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={fetchSummary}
            className="font-semibold underline hover:opacity-80"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Metrics Grid */}
      <section aria-label="Workspace overview statistics">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 sm:gap-4">
          {loading
            ? Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <Skeleton width={32} height={32} rounded="lg" />
                  </div>
                  <Skeleton width="55%" height={24} rounded="md" />
                  <Skeleton width="80%" height={12} rounded="full" />
                </div>
              ))
            : kpiCards.map((card) => {
                const Icon = card.icon;
                return (
                  <Link
                    key={card.label}
                    to={card.to}
                    className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm hover:border-indigo-300 dark:hover:border-indigo-700/80 transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <div
                        className={`flex h-9 w-9 items-center justify-center rounded-lg ${card.accent}`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <ArrowUpRight className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600 group-hover:text-indigo-500 transition-colors" />
                    </div>
                    <div className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                      {card.value}
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
                      {card.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500 truncate">
                      {card.hint}
                    </div>
                  </Link>
                );
              })}
        </div>
      </section>

      {/* Quick Access Actions */}
      <section aria-label="Quick access actions">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {quickActions.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-3 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50/30 dark:hover:bg-indigo-950/20 transition-all"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {item.label}
                  </div>
                  <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {item.desc}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Main Two-Column Content Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left 2 Columns */}
        <div className="space-y-6 lg:col-span-2">
          {/* Today's & Upcoming Classes */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">
                  <Video className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Today&apos;s &amp; Upcoming Classes
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {active.length} active · {upcoming.length} upcoming
                  </p>
                </div>
              </div>
              <Link
                to="/classroom"
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Open Classroom
              </Link>
            </div>

            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex items-center justify-between gap-3 py-2">
                    <div className="space-y-1.5 flex-1">
                      <Skeleton width="50%" height={14} />
                      <Skeleton width="35%" height={11} />
                    </div>
                    <Skeleton width={68} height={30} rounded="lg" />
                  </div>
                ))}
              </div>
            ) : active.length + upcoming.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 px-4 text-center">
                <CalendarDays className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600 mb-2" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No upcoming classes scheduled
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Start an instant session or sync your Google Calendar in Live Classroom.
                </p>
                <Link
                  to="/classroom"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
                >
                  <Video className="h-3.5 w-3.5" />
                  Go to Live Classroom
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {[...active, ...upcoming].slice(0, 6).map((m) => (
                  <li key={m.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {m.title}
                        </p>
                        {m.status === 'live' && (
                          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Live
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                        {m.subject ? `${m.subject} · ` : ''}
                        {new Date(m.startTime).toLocaleString()}
                      </p>
                    </div>
                    {m.meetUri ? (
                      <a
                        href={m.meetUri}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-indigo-700 transition-colors"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Join
                      </a>
                    ) : (
                      <Link
                        to="/classroom"
                        className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-indigo-700 transition-colors"
                      >
                        Open
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Recently Generated AI Notes & Recent Recordings */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Recent AI Notes */}
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Recent AI Notes
                  </h2>
                </div>
                <Link
                  to="/notes"
                  className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  View all
                </Link>
              </div>

              {loading ? (
                <div className="space-y-3">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="space-y-1.5">
                      <Skeleton width="75%" height={14} />
                      <Skeleton width="45%" height={11} />
                    </div>
                  ))}
                </div>
              ) : recentNotes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-6 px-3 text-center">
                  <Sparkles className="mx-auto h-5 w-5 text-slate-300 dark:text-slate-600 mb-1.5" />
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No AI lecture notes yet.
                  </p>
                  <Link
                    to="/notes"
                    className="mt-2 inline-block text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Open AI Lecture Assistant
                  </Link>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {recentNotes.slice(0, 5).map((note) => (
                    <li key={note.id} className="py-2.5">
                      <Link
                        to="/notes"
                        className="group block"
                      >
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                          {note.lectureInfo.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {note.lectureInfo.subject} · {note.outputLanguage.toUpperCase()} ·{' '}
                          {formatRelativeTime(note.createdAt)}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Recent Lecture Recordings */}
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Mic className="h-4 w-4 text-rose-500" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Recent Recordings
                  </h2>
                </div>
                <Link
                  to="/lectures"
                  className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Library
                </Link>
              </div>

              {loading ? (
                <div className="space-y-3">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="space-y-1.5">
                      <Skeleton width="70%" height={14} />
                      <Skeleton width="50%" height={11} />
                    </div>
                  ))}
                </div>
              ) : recentRecordings.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-6 px-3 text-center">
                  <PlayCircle className="mx-auto h-5 w-5 text-slate-300 dark:text-slate-600 mb-1.5" />
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No lecture recordings uploaded yet.
                  </p>
                  <Link
                    to="/classroom"
                    className="mt-2 inline-block text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Record a class
                  </Link>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {recentRecordings.slice(0, 5).map((rec) => (
                    <li key={rec.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {rec.fileName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDuration(rec.durationSeconds)} · {formatRelativeTime(rec.createdAt)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                          rec.status === 'uploaded'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : rec.status === 'failed'
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {rec.status.replace(/_/g, ' ')}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          {/* Student Attendance Overview */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Attendance Overview
                </h2>
              </div>
              <Link
                to="/attendance"
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Details
              </Link>
            </div>

            {loading ? (
              <div className="space-y-3">
                <Skeleton width="100%" height={48} rounded="lg" />
                <Skeleton width="100%" height={80} rounded="lg" />
              </div>
            ) : !attendanceOverview || attendanceOverview.totalSessions === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-6 px-3 text-center">
                <Users className="mx-auto h-5 w-5 text-slate-300 dark:text-slate-600 mb-1.5" />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No attendance sessions recorded yet.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 p-2.5 text-center">
                    <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {attendanceOverview.totalSessions}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">Sessions</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 p-2.5 text-center">
                    <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {attendanceOverview.totalCheckIns}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">Check-ins</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 p-2.5 text-center">
                    <div className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                      {attendanceOverview.averageAttendancePerSession}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">Avg/class</div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {attendanceOverview.recentSessions.slice(0, 4).map((s) => {
                    const pct = Math.max(8, Math.round((s.studentCount / maxSessionAttendees) * 100));
                    return (
                      <div key={s.id} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="truncate font-medium text-slate-700 dark:text-slate-300 pr-2">
                            {s.title}
                          </span>
                          <span className="shrink-0 font-semibold text-slate-900 dark:text-slate-100">
                            {s.studentCount}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Recent Workspace Activity */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <Activity className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent Activity
              </h2>
            </div>

            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-start gap-2.5">
                    <Skeleton width={8} height={8} rounded="full" className="mt-1.5" />
                    <div className="flex-1 space-y-1">
                      <Skeleton width="80%" height={12} />
                      <Skeleton width="50%" height={10} />
                    </div>
                  </div>
                ))}
              </div>
            ) : recentActivity.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-6 px-3 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Workspace activity will appear here as you teach, record lectures, and generate notes.
                </p>
              </div>
            ) : (
              <ul className="space-y-3">
                {recentActivity.slice(0, 7).map((item) => (
                  <li key={item.id}>
                    <Link
                      to={item.href}
                      className="group flex items-start gap-3 rounded-lg p-1.5 -mx-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          item.type === 'meeting'
                            ? 'bg-emerald-500'
                            : item.type === 'note'
                            ? 'bg-violet-500'
                            : item.type === 'pdf'
                            ? 'bg-blue-500'
                            : item.type === 'recording'
                            ? 'bg-rose-500'
                            : item.type === 'code'
                            ? 'bg-amber-500'
                            : 'bg-indigo-500'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                          {item.title}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {item.subtitle} · {formatRelativeTime(item.timestamp)}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Compact Code Studio Card */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Recent Code Projects
                </h2>
              </div>
              <Link
                to="/code-studio"
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Open IDE
              </Link>
            </div>
            {loading ? (
              <div className="space-y-2">
                <Skeleton width="75%" height={13} />
                <Skeleton width="60%" height={13} />
              </div>
            ) : recentProjects.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No saved projects yet.{' '}
                <Link to="/code-studio" className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
                  Create one
                </Link>
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {recentProjects.slice(0, 3).map((proj) => (
                  <li key={proj.id} className="py-2 flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                      {proj.title}
                    </span>
                    <span className="shrink-0 rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-600 dark:text-slate-300">
                      {proj.language}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
