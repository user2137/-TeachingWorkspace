import React, { useEffect, useState } from 'react';
import { X, CalendarDays, AlertCircle } from 'lucide-react';
import {
  CalendarEventRecord,
  CourseRecord,
  StudentRecord,
} from '@teaching-workspace/shared';

export interface ScheduleEventFormValues {
  title: string;
  description: string;
  courseId: string;
  subject: string;
  studentIds: string[];
  date: string;
  time: string;
  durationMinutes: number;
  reminderMinutes: number;
  allowConflict: boolean;
}

interface ScheduleEventModalProps {
  open: boolean;
  initialEvent?: CalendarEventRecord | null;
  defaultDate?: string;
  courses: CourseRecord[];
  students: StudentRecord[];
  saving?: boolean;
  error?: string | null;
  hasConflictError?: boolean;
  onSubmit: (values: ScheduleEventFormValues) => Promise<void> | void;
  onClose: () => void;
}

function toLocalDateInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toLocalTimeInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const ScheduleEventModal: React.FC<ScheduleEventModalProps> = ({
  open,
  initialEvent,
  defaultDate,
  courses,
  students,
  saving = false,
  error,
  hasConflictError = false,
  onSubmit,
  onClose,
}) => {
  const [values, setValues] = useState<ScheduleEventFormValues>({
    title: '',
    description: '',
    courseId: '',
    subject: '',
    studentIds: [],
    date: defaultDate || new Date().toISOString().slice(0, 10),
    time: '10:00',
    durationMinutes: 60,
    reminderMinutes: 15,
    allowConflict: false,
  });

  useEffect(() => {
    if (!open) return;
    if (initialEvent) {
      setValues({
        title: initialEvent.title,
        description: initialEvent.description || '',
        courseId: initialEvent.courseId || '',
        subject: initialEvent.subject || '',
        studentIds: initialEvent.studentIds || [],
        date: toLocalDateInput(initialEvent.startTime),
        time: toLocalTimeInput(initialEvent.startTime),
        durationMinutes: initialEvent.durationMinutes || 60,
        reminderMinutes: initialEvent.reminderMinutes ?? 15,
        allowConflict: false,
      });
    } else {
      setValues({
        title: '',
        description: '',
        courseId: '',
        subject: '',
        studentIds: [],
        date: defaultDate || new Date().toISOString().slice(0, 10),
        time: '10:00',
        durationMinutes: 60,
        reminderMinutes: 15,
        allowConflict: false,
      });
    }
  }, [open, initialEvent, defaultDate]);

  if (!open) return null;

  const handleCourseChange = (courseId: string) => {
    const course = courses.find((c) => c.id === courseId);
    setValues((v) => ({
      ...v,
      courseId,
      subject: course ? course.subject : v.subject,
      studentIds: course && course.studentIds?.length > 0 ? course.studentIds : v.studentIds,
    }));
  };

  const toggleStudent = (sid: string) => {
    setValues((v) => ({
      ...v,
      studentIds: v.studentIds.includes(sid)
        ? v.studentIds.filter((id) => id !== sid)
        : [...v.studentIds, sid],
    }));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">
              <CalendarDays className="h-4 w-4" />
            </div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {initialEvent ? 'Edit Scheduled Class' : 'Schedule New Class'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(values);
          }}
          className="p-6 space-y-4"
        >
          {error && (
            <div className="rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              {hasConflictError && (
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={values.allowConflict}
                    onChange={(e) =>
                      setValues((v) => ({ ...v, allowConflict: e.target.checked }))
                    }
                    className="rounded border-rose-300 text-rose-600"
                  />
                  Schedule anyway despite time conflict
                </label>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Class Title *
              </label>
              <input
                type="text"
                required
                value={values.title}
                onChange={(e) => setValues((v) => ({ ...v, title: e.target.value }))}
                placeholder="e.g., Binary Trees & Traversal"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Course (optional)
              </label>
              <select
                value={values.courseId}
                onChange={(e) => handleCourseChange(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="">No course selected</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Subject
              </label>
              <input
                type="text"
                value={values.subject}
                onChange={(e) => setValues((v) => ({ ...v, subject: e.target.value }))}
                placeholder="e.g., Computer Science"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Date *
              </label>
              <input
                type="date"
                required
                value={values.date}
                onChange={(e) => setValues((v) => ({ ...v, date: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Start Time *
              </label>
              <input
                type="time"
                required
                value={values.time}
                onChange={(e) => setValues((v) => ({ ...v, time: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Duration (minutes)
              </label>
              <select
                value={values.durationMinutes}
                onChange={(e) =>
                  setValues((v) => ({ ...v, durationMinutes: Number(e.target.value) }))
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value={30}>30 minutes</option>
                <option value={45}>45 minutes</option>
                <option value={60}>60 minutes</option>
                <option value={90}>90 minutes</option>
                <option value={120}>120 minutes</option>
                <option value={180}>180 minutes</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Reminder
              </label>
              <select
                value={values.reminderMinutes}
                onChange={(e) =>
                  setValues((v) => ({ ...v, reminderMinutes: Number(e.target.value) }))
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value={5}>5 min before</option>
                <option value={10}>10 min before</option>
                <option value={15}>15 min before</option>
                <option value={30}>30 min before</option>
                <option value={60}>1 hour before</option>
              </select>
            </div>
          </div>

          {students.length > 0 && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Assign Students ({values.studentIds.length} selected)
              </label>
              <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                {students.map((s) => (
                  <label
                    key={s.id}
                    className="flex items-center gap-2.5 px-3 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={values.studentIds.includes(s.id)}
                      onChange={() => toggleStudent(s.id)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {s.name}
                    </span>
                    <span className="ml-auto text-[10px] text-slate-400 truncate">
                      {s.email}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Meeting Description / Agenda
            </label>
            <textarea
              rows={2}
              value={values.description}
              onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))}
              placeholder="Topics to cover, pre-reading instructions…"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving…' : initialEvent ? 'Save Changes' : 'Schedule Class'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
