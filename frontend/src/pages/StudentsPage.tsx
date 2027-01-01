import React, { useCallback, useEffect, useState } from 'react';
import {
  Users,
  Plus,
  Search,
  Edit2,
  Trash2,
  Mail,
  Phone,
  Link as LinkIcon,
  X,
  ClipboardCheck,
  BookOpen,
  ClipboardList,
  RefreshCw,
  Copy,
  Check,
} from 'lucide-react';
import {
  AssignmentRecord,
  CourseRecord,
  PaginatedResponse,
  StudentRecord,
} from '@teaching-workspace/shared';
import { apiRequest } from '../lib/api';
import {
  StudentFormModal,
  StudentFormValues,
} from '../components/students/StudentFormModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Skeleton } from '../components/ui/Skeleton';

interface StudentDetailPayload {
  student: StudentRecord;
  enrolledCourses: CourseRecord[];
  attendanceHistory: Array<{
    sessionId: string;
    roomId: string;
    title: string;
    subject?: string;
    date: string;
    durationMinutes: number;
    status: string;
  }>;
  assignments: AssignmentRecord[];
}

const STATUS_BADGE: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
  invited: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/60',
  inactive: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
};

export const StudentsPage: React.FC = () => {
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [courseFilter, setCourseFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<StudentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [profileDetail, setProfileDetail] = useState<StudentDetailPayload | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (courseFilter !== 'all') params.set('courseId', courseFilter);
      params.set('sort', sortBy);
      params.set('pageSize', '100');

      const [stuRes, courseRes] = await Promise.all([
        apiRequest<PaginatedResponse<StudentRecord>>(`/students?${params.toString()}`),
        apiRequest<PaginatedResponse<CourseRecord>>('/courses?pageSize=200').catch(() => ({
          items: [],
          total: 0,
          page: 1,
          pageSize: 200,
          totalPages: 1,
        })),
      ]);
      setStudents(stuRes.items);
      setCourses(courseRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load students.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, courseFilter, sortBy]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const openProfile = async (student: StudentRecord) => {
    setProfileLoading(true);
    setInviteUrl(null);
    setCopiedInvite(false);
    try {
      const detail = await apiRequest<StudentDetailPayload>(`/students/${student.id}`);
      setProfileDetail(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load student profile.');
    } finally {
      setProfileLoading(false);
    }
  };

  const handleSaveStudent = async (values: StudentFormValues) => {
    setSaving(true);
    setFormError(null);
    try {
      if (editingStudent) {
        const res = await apiRequest<{ student: StudentRecord }>(
          `/students/${editingStudent.id}`,
          {
            method: 'PUT',
            body: JSON.stringify(values),
          }
        );
        if (values.courseIds) {
          await apiRequest(`/students/${editingStudent.id}/enroll`, {
            method: 'POST',
            body: JSON.stringify({ courseIds: values.courseIds }),
          });
        }
        setStudents((prev) =>
          prev.map((s) => (s.id === res.student.id ? { ...res.student, courseIds: values.courseIds } : s))
        );
        showToast('Student profile updated.');
      } else {
        const res = await apiRequest<{ student: StudentRecord }>('/students', {
          method: 'POST',
          body: JSON.stringify(values),
        });
        setStudents((prev) => [res.student, ...prev]);
        showToast('Student added successfully.');
      }
      setModalOpen(false);
      setEditingStudent(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save student.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStudent = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/students/${deleteTarget.id}`, { method: 'DELETE' });
      setStudents((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      if (profileDetail?.student.id === deleteTarget.id) setProfileDetail(null);
      setDeleteTarget(null);
      showToast('Student removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove student.');
    } finally {
      setDeleting(false);
    }
  };

  const handleGenerateInvite = async (studentId: string) => {
    try {
      const res = await apiRequest<{ inviteUrl: string }>(`/students/${studentId}/invite`, {
        method: 'POST',
      });
      setInviteUrl(res.inviteUrl);
      showToast('Secure invitation link generated.');
      fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate invite link.');
    }
  };

  const copyInviteLink = async () => {
    if (!inviteUrl) return;
    await navigator.clipboard.writeText(inviteUrl);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  const courseNameMap = new Map(courses.map((c) => [c.id, c.title]));

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Students</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {students.length} student(s) in your single-teacher roster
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
              setEditingStudent(null);
              setFormError(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Add Student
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

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-sm">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, phone, or student ID…"
            className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs text-slate-700 dark:text-slate-200 focus:border-indigo-500 focus:outline-none"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="invited">Invited</option>
          <option value="inactive">Inactive</option>
        </select>
        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs text-slate-700 dark:text-slate-200 focus:border-indigo-500 focus:outline-none"
        >
          <option value="all">All Courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs text-slate-700 dark:text-slate-200 focus:border-indigo-500 focus:outline-none"
        >
          <option value="name">Sort: Name (A–Z)</option>
          <option value="newest">Sort: Recently Added</option>
          <option value="code">Sort: Student ID</option>
        </select>
      </div>

      {/* Students Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} width="100%" height={40} rounded="lg" />
            ))}
          </div>
        ) : students.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <Users className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600 mb-3" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No students found
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add students to track enrollment, attendance, and generate invite links.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingStudent(null);
                setFormError(null);
                setModalOpen(true);
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Add First Student
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Courses</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {students.map((s) => {
                  const initials = s.name
                    .split(' ')
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((p) => p[0]?.toUpperCase())
                    .join('') || 'S';
                  const st = s.status || 'active';
                  return (
                    <tr
                      key={s.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => openProfile(s)}
                          className="flex items-center gap-3 text-left group"
                        >
                          {s.photoURL ? (
                            <img
                              src={s.photoURL}
                              alt={s.name}
                              className="h-8 w-8 rounded-full object-cover shrink-0"
                            />
                          ) : (
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                              {initials}
                            </div>
                          )}
                          <span className="font-semibold text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                            {s.name}
                          </span>
                        </button>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {s.studentCode || '—'}
                      </td>
                      <td className="px-4 py-3 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                          <Mail className="h-3 w-3 text-slate-400" />
                          <span className="truncate max-w-[200px]">{s.email}</span>
                        </div>
                        {s.phone && (
                          <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                            <Phone className="h-3 w-3 text-slate-400" />
                            <span>{s.phone}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {(s.courseIds || []).length === 0 ? (
                          <span className="text-slate-400">None</span>
                        ) : (
                          <div className="flex flex-wrap gap-1 max-w-[220px]">
                            {(s.courseIds || []).slice(0, 2).map((cid) => (
                              <span
                                key={cid}
                                className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:text-slate-300 truncate max-w-[140px]"
                              >
                                {courseNameMap.get(cid) || 'Course'}
                              </span>
                            ))}
                            {(s.courseIds || []).length > 2 && (
                              <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-500">
                                +{(s.courseIds || []).length - 2}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${
                            STATUS_BADGE[st] || STATUS_BADGE.active
                          }`}
                        >
                          {st}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openProfile(s)}
                            className="rounded-lg px-2 py-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/30"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingStudent(s);
                              setFormError(null);
                              setModalOpen(true);
                            }}
                            title="Edit student"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(s)}
                            title="Remove student"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Student Profile Drawer */}
      {(profileDetail || profileLoading) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm">
          <div className="relative flex h-full w-full max-w-md flex-col border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Student Profile
              </h2>
              <button
                type="button"
                onClick={() => {
                  setProfileDetail(null);
                  setInviteUrl(null);
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {profileLoading || !profileDetail ? (
              <div className="p-6 space-y-4">
                <Skeleton width="60%" height={20} />
                <Skeleton width="100%" height={80} rounded="lg" />
                <Skeleton width="100%" height={120} rounded="lg" />
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-base font-bold text-indigo-700 dark:text-indigo-300">
                    {profileDetail.student.name[0]?.toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                      {profileDetail.student.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {profileDetail.student.email}
                    </p>
                    <p className="text-[11px] font-mono text-slate-400">
                      {profileDetail.student.studentCode}
                    </p>
                  </div>
                </div>

                {/* Invite action */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Secure Invitation
                    </span>
                    <button
                      type="button"
                      onClick={() => handleGenerateInvite(profileDetail.student.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                    >
                      <LinkIcon className="h-3 w-3" />
                      Generate Link
                    </button>
                  </div>
                  {inviteUrl && (
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5">
                      <span className="flex-1 truncate font-mono text-[10px] text-slate-600 dark:text-slate-300">
                        {inviteUrl}
                      </span>
                      <button
                        type="button"
                        onClick={copyInviteLink}
                        className="text-indigo-600 dark:text-indigo-400 shrink-0"
                        title="Copy invite link"
                      >
                        {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  )}
                </div>

                {/* Enrolled courses */}
                <section className="space-y-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <BookOpen className="h-3.5 w-3.5" />
                    Enrolled Courses ({profileDetail.enrolledCourses.length})
                  </h4>
                  {profileDetail.enrolledCourses.length === 0 ? (
                    <p className="text-xs text-slate-400">Not enrolled in any courses yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {profileDetail.enrolledCourses.map((c) => (
                        <li
                          key={c.id}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                        >
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{c.title}</p>
                          <p className="text-[11px] text-slate-500">{c.subject}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {/* Attendance History */}
                <section className="space-y-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    Attendance History ({profileDetail.attendanceHistory.length})
                  </h4>
                  {profileDetail.attendanceHistory.length === 0 ? (
                    <p className="text-xs text-slate-400">No attendance records matched yet.</p>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                      {profileDetail.attendanceHistory.slice(0, 10).map((a) => (
                        <li key={a.sessionId} className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                              {a.title}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {new Date(a.date).toLocaleDateString()} · {a.durationMinutes} min
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            {a.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {/* Assignments */}
                <section className="space-y-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <ClipboardList className="h-3.5 w-3.5" />
                    Assignments ({profileDetail.assignments.length})
                  </h4>
                  {profileDetail.assignments.length === 0 ? (
                    <p className="text-xs text-slate-400">No assignments linked to enrolled courses.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {profileDetail.assignments.map((a) => (
                        <li
                          key={a.id}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                        >
                          <p className="font-medium text-slate-900 dark:text-slate-100">{a.title}</p>
                          {a.dueDate && (
                            <p className="text-[11px] text-slate-500">Due: {a.dueDate}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
      )}

      <StudentFormModal
        open={modalOpen}
        initialStudent={editingStudent}
        courses={courses}
        saving={saving}
        error={formError}
        onSubmit={handleSaveStudent}
        onClose={() => {
          setModalOpen(false);
          setEditingStudent(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Student"
        description={`Remove "${deleteTarget?.name}" from your roster? They will also be unenrolled from assigned courses.`}
        confirmLabel="Remove Student"
        loading={deleting}
        onConfirm={handleDeleteStudent}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
