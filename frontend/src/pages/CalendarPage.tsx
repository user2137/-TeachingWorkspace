import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Video,
  Edit2,
  Trash2,
  Ban,
  Copy,
  Check,
  Clock,
  Bell,
  Users,
  RefreshCw,
} from 'lucide-react';
import {
  CalendarEventRecord,
  CourseRecord,
  PaginatedResponse,
  StudentRecord,
} from '@teaching-workspace/shared';
import { apiRequest, ApiError } from '../lib/api';
import {
  ScheduleEventFormValues,
  ScheduleEventModal,
} from '../components/calendar/ScheduleEventModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Skeleton } from '../components/ui/Skeleton';

type CalendarView = 'day' | 'week' | 'month';

const STATUS_STYLE: Record<string, string> = {
  scheduled: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/60',
  live: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60',
  completed: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  cancelled: 'bg-rose-50 text-rose-600 border-rose-200 line-through dark:bg-rose-950/30 dark:text-rose-400 dark:border-rose-900/50',
};

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatDateKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const CalendarPage: React.FC = () => {
  const navigate = useNavigate();
  const [view, setView] = useState<CalendarView>('month');
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [events, setEvents] = useState<CalendarEventRecord[]>([]);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEventRecord | null>(null);
  const [defaultModalDate, setDefaultModalDate] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [hasConflictError, setHasConflictError] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<CalendarEventRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [evtRes, courseRes, stuRes] = await Promise.all([
        apiRequest<PaginatedResponse<CalendarEventRecord>>('/calendar?pageSize=200'),
        apiRequest<PaginatedResponse<CourseRecord>>('/courses?pageSize=200').catch(() => ({
          items: [],
          total: 0,
          page: 1,
          pageSize: 200,
          totalPages: 1,
        })),
        apiRequest<PaginatedResponse<StudentRecord>>('/students?pageSize=200').catch(() => ({
          items: [],
          total: 0,
          page: 1,
          pageSize: 200,
          totalPages: 1,
        })),
      ]);
      setEvents(evtRes.items);
      setCourses(courseRes.items);
      setStudents(stuRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load calendar events.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const shiftCursor = (dir: -1 | 1) => {
    setCursorDate((prev) => {
      const next = new Date(prev);
      if (view === 'day') next.setDate(next.getDate() + dir);
      else if (view === 'week') next.setDate(next.getDate() + dir * 7);
      else next.setMonth(next.getMonth() + dir);
      return next;
    });
  };

  const handleSaveEvent = async (values: ScheduleEventFormValues) => {
    setSaving(true);
    setFormError(null);
    setHasConflictError(false);

    const startDate = new Date(`${values.date}T${values.time}:00`);
    const payload = {
      title: values.title,
      description: values.description,
      courseId: values.courseId,
      subject: values.subject,
      studentIds: values.studentIds,
      startTime: startDate.toISOString(),
      durationMinutes: values.durationMinutes,
      reminderMinutes: values.reminderMinutes,
      allowConflict: values.allowConflict,
    };

    try {
      if (editingEvent) {
        const res = await apiRequest<{ event: CalendarEventRecord }>(
          `/calendar/${editingEvent.id}`,
          { method: 'PUT', body: JSON.stringify(payload) }
        );
        setEvents((prev) => prev.map((e) => (e.id === res.event.id ? res.event : e)));
        showToast('Class updated.');
      } else {
        const res = await apiRequest<{ event: CalendarEventRecord }>('/calendar', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setEvents((prev) => [...prev, res.event]);
        showToast('Class scheduled.');
      }
      setModalOpen(false);
      setEditingEvent(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setHasConflictError(true);
      }
      setFormError(err instanceof Error ? err.message : 'Failed to save class.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEvent = async (evt: CalendarEventRecord) => {
    try {
      const res = await apiRequest<{ event: CalendarEventRecord }>(
        `/calendar/${evt.id}/cancel`,
        { method: 'POST' }
      );
      setEvents((prev) => prev.map((e) => (e.id === res.event.id ? res.event : e)));
      showToast('Class cancelled.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel class.');
    }
  };

  const handleDeleteEvent = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/calendar/${deleteTarget.id}`, { method: 'DELETE' });
      setEvents((prev) => prev.filter((e) => e.id !== deleteTarget.id));
      setDeleteTarget(null);
      showToast('Class deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete class.');
    } finally {
      setDeleting(false);
    }
  };

  const handleStartClass = async (evt: CalendarEventRecord) => {
    try {
      const res = await apiRequest<{ event: CalendarEventRecord; classroomPath: string }>(
        `/calendar/${evt.id}/start`,
        { method: 'POST' }
      );
      setEvents((prev) => prev.map((e) => (e.id === res.event.id ? res.event : e)));
      navigate(res.classroomPath || '/classroom');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start class.');
    }
  };

  const handleCopyLink = async (evt: CalendarEventRecord) => {
    await navigator.clipboard.writeText(evt.meetingLink);
    setCopiedId(evt.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Build Month Grid days (Sun..Sat)
  const monthGridDays = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const gridStart = new Date(year, month, 1 - startOffset);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      return d;
    });
  }, [cursorDate]);

  // Build Week Grid days
  const weekDays = useMemo(() => {
    const start = new Date(cursorDate);
    start.setDate(cursorDate.getDate() - cursorDate.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursorDate]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventRecord[]>();
    for (const evt of events) {
      const key = formatDateKey(new Date(evt.startTime));
      const list = map.get(key) || [];
      list.push(evt);
      map.set(key, list);
    }
    return map;
  }, [events]);

  const upcomingReminders = useMemo(() => {
    const now = Date.now();
    return events
      .filter(
        (e) =>
          (e.status === 'scheduled' || e.status === 'live') &&
          new Date(e.endTime).getTime() >= now
      )
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
      .slice(0, 6);
  }, [events]);

  const headerLabel = useMemo(() => {
    if (view === 'day') {
      return cursorDate.toLocaleDateString(undefined, {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    }
    if (view === 'week') {
      const first = weekDays[0];
      const last = weekDays[6];
      return `${first.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${last.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
    }
    return cursorDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }, [cursorDate, view, weekDays]);

  const today = new Date();
  const dayEvents = eventsByDate.get(formatDateKey(cursorDate)) || [];

  const renderEventCard = (evt: CalendarEventRecord) => (
    <div
      key={evt.id}
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${
                STATUS_STYLE[evt.status] || STATUS_STYLE.scheduled
              }`}
            >
              {evt.status}
            </span>
            {evt.courseTitle && (
              <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                {evt.courseTitle}
              </span>
            )}
          </div>
          <h3 className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
            {evt.title}
          </h3>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {evt.status !== 'cancelled' && evt.status !== 'completed' && (
            <button
              type="button"
              onClick={() => handleStartClass(evt)}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700"
            >
              <Video className="h-3 w-3" />
              {evt.status === 'live' ? 'Join' : 'Start'}
            </button>
          )}
          <button
            type="button"
            onClick={() => handleCopyLink(evt)}
            title="Copy student join link"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            {copiedId === evt.id ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingEvent(evt);
              setFormError(null);
              setHasConflictError(false);
              setModalOpen(true);
            }}
            title="Edit class"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <Edit2 className="h-3.5 w-3.5" />
          </button>
          {evt.status === 'scheduled' && (
            <button
              type="button"
              onClick={() => handleCancelEvent(evt)}
              title="Cancel class"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-950/30"
            >
              <Ban className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setDeleteTarget(evt)}
            title="Delete class"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {evt.description && (
        <p className="text-xs text-slate-500 dark:text-slate-400">{evt.description}</p>
      )}

      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3.5 w-3.5" />
          {new Date(evt.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} –{' '}
          {new Date(evt.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ({evt.durationMinutes}m)
        </span>
        <span className="inline-flex items-center gap-1">
          <Users className="h-3.5 w-3.5" />
          {evt.studentIds?.length || 0} student(s)
        </span>
        <span className="inline-flex items-center gap-1">
          <Bell className="h-3.5 w-3.5" />
          {evt.reminderMinutes ?? 15}m reminder
        </span>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Schedule &amp; Calendar
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Schedule classes with automatic conflict protection and instant classroom links
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingEvent(null);
              setDefaultModalDate(formatDateKey(cursorDate));
              setFormError(null);
              setHasConflictError(false);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Schedule Class
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          {toast}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Calendar Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-sm">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftCursor(-1)}
            aria-label="Previous"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setCursorDate(new Date())}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => shiftCursor(1)}
            aria-label="Next"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <span className="ml-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            {headerLabel}
          </span>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5">
          {(['day', 'week', 'month'] as CalendarView[]).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                view === v
                  ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
        {/* Main Calendar Canvas */}
        <div className="lg:col-span-3">
          {loading ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <Skeleton width="100%" height={360} rounded="lg" />
            </div>
          ) : view === 'month' ? (
            <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
              <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <div
                    key={d}
                    className="py-2 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500"
                  >
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800">
                {monthGridDays.map((day) => {
                  const key = formatDateKey(day);
                  const dayEvts = eventsByDate.get(key) || [];
                  const isCurrentMonth = day.getMonth() === cursorDate.getMonth();
                  const isToday = isSameDay(day, today);
                  return (
                    <div
                      key={key}
                      onClick={() => {
                        setCursorDate(day);
                        setView('day');
                      }}
                      className={`min-h-[96px] p-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                        !isCurrentMonth ? 'bg-slate-50/50 dark:bg-slate-950/40 text-slate-400' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between px-1 mb-1">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                            isToday
                              ? 'bg-indigo-600 text-white'
                              : isCurrentMonth
                              ? 'text-slate-700 dark:text-slate-200'
                              : 'text-slate-400'
                          }`}
                        >
                          {day.getDate()}
                        </span>
                        {dayEvts.length > 0 && (
                          <span className="text-[10px] font-medium text-slate-400">
                            {dayEvts.length}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1">
                        {dayEvts.slice(0, 2).map((e) => (
                          <div
                            key={e.id}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              setEditingEvent(e);
                              setFormError(null);
                              setHasConflictError(false);
                              setModalOpen(true);
                            }}
                            className={`truncate rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                              STATUS_STYLE[e.status] || STATUS_STYLE.scheduled
                            }`}
                          >
                            {new Date(e.startTime).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            {e.title}
                          </div>
                        ))}
                        {dayEvts.length > 2 && (
                          <div className="px-1 text-[10px] font-medium text-slate-400">
                            +{dayEvts.length - 2} more
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : view === 'week' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-7">
              {weekDays.map((day) => {
                const key = formatDateKey(day);
                const list = eventsByDate.get(key) || [];
                const isToday = isSameDay(day, today);
                return (
                  <div
                    key={key}
                    className={`rounded-xl border p-3 min-h-[220px] space-y-2 ${
                      isToday
                        ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/20 dark:bg-indigo-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="text-center pb-2 border-b border-slate-100 dark:border-slate-800">
                      <div className="text-[10px] font-semibold uppercase text-slate-500">
                        {day.toLocaleDateString(undefined, { weekday: 'short' })}
                      </div>
                      <div
                        className={`mt-0.5 inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                          isToday ? 'bg-indigo-600 text-white' : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {day.getDate()}
                      </div>
                    </div>
                    {list.length === 0 ? (
                      <p className="text-[10px] text-center text-slate-400 pt-4">No classes</p>
                    ) : (
                      list.map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          onClick={() => {
                            setEditingEvent(e);
                            setFormError(null);
                            setHasConflictError(false);
                            setModalOpen(true);
                          }}
                          className={`w-full text-left rounded-lg border p-2 text-[10px] ${
                            STATUS_STYLE[e.status] || STATUS_STYLE.scheduled
                          }`}
                        >
                          <div className="font-bold truncate">{e.title}</div>
                          <div className="mt-0.5 opacity-80">
                            {new Date(e.startTime).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              {dayEvents.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-14 text-center">
                  <CalendarDays className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600 mb-2" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    No classes scheduled for this day
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEvent(null);
                      setDefaultModalDate(formatDateKey(cursorDate));
                      setFormError(null);
                      setHasConflictError(false);
                      setModalOpen(true);
                    }}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Schedule Class
                  </button>
                </div>
              ) : (
                dayEvents.map(renderEventCard)
              )}
            </div>
          )}
        </div>

        {/* Upcoming Reminders Sidebar */}
        <aside className="space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Upcoming Classes
              </h2>
            </div>
            {upcomingReminders.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                No upcoming scheduled classes.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {upcomingReminders.map((e) => (
                  <li
                    key={e.id}
                    className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {e.title}
                      </p>
                      {e.status === 'live' && (
                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0 mt-1" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {new Date(e.startTime).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · {e.durationMinutes}m
                    </p>
                    <button
                      type="button"
                      onClick={() => handleStartClass(e)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      <Video className="h-3 w-3" />
                      {e.status === 'live' ? 'Join Classroom' : 'Start Classroom'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      <ScheduleEventModal
        open={modalOpen}
        initialEvent={editingEvent}
        defaultDate={defaultModalDate}
        courses={courses}
        students={students}
        saving={saving}
        error={formError}
        hasConflictError={hasConflictError}
        onSubmit={handleSaveEvent}
        onClose={() => {
          setModalOpen(false);
          setEditingEvent(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Scheduled Class"
        description={`Are you sure you want to permanently delete "${deleteTarget?.title}"?`}
        confirmLabel="Delete Class"
        loading={deleting}
        onConfirm={handleDeleteEvent}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
