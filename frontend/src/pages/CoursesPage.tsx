import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Plus,
  Search,
  Edit2,
  Trash2,
  Users,
  Layers,
  Calendar,
  ArrowLeft,
  CheckCircle2,
  Circle,
  Link as LinkIcon,
  FileText,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import {
  CourseChapter,
  CourseRecord,
  CourseResourceRef,
  PaginatedResponse,
  StudentRecord,
} from '@teaching-workspace/shared';
import { apiRequest } from '../lib/api';
import { CourseFormModal, CourseFormValues } from '../components/courses/CourseFormModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Skeleton } from '../components/ui/Skeleton';

const STATUS_BADGE: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
  draft: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
  completed: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

export const CoursesPage: React.FC = () => {
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [allStudents, setAllStudents] = useState<StudentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<CourseRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [selectedCourse, setSelectedCourse] = useState<CourseRecord | null>(null);
  const [detailTab, setDetailTab] = useState<'chapters' | 'students' | 'resources'>('chapters');
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [newTopicInputs, setNewTopicInputs] = useState<Record<string, string>>({});
  const [newResourceTitle, setNewResourceTitle] = useState('');
  const [newResourceUrl, setNewResourceUrl] = useState('');
  const [newResourceType, setNewResourceType] = useState<'link' | 'pdf' | 'note'>('link');
  const [savingDetail, setSavingDetail] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const fetchCourses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      params.set('sort', sortBy);
      params.set('pageSize', '100');

      const [courseRes, studentRes] = await Promise.all([
        apiRequest<PaginatedResponse<CourseRecord>>(`/courses?${params.toString()}`),
        apiRequest<PaginatedResponse<StudentRecord>>('/students?pageSize=200').catch(() => ({
          items: [],
          total: 0,
          page: 1,
          pageSize: 200,
          totalPages: 1,
        })),
      ]);
      setCourses(courseRes.items);
      setAllStudents(studentRes.items);
      setSelectedCourse((prev) =>
        prev ? courseRes.items.find((c) => c.id === prev.id) || null : null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load courses.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, sortBy]);

  useEffect(() => {
    fetchCourses();
  }, [fetchCourses]);

  const handleSaveCourse = async (values: CourseFormValues) => {
    setSaving(true);
    setFormError(null);
    try {
      if (editingCourse) {
        const res = await apiRequest<{ course: CourseRecord }>(
          `/courses/${editingCourse.id}`,
          {
            method: 'PUT',
            body: JSON.stringify(values),
          }
        );
        setCourses((prev) => prev.map((c) => (c.id === res.course.id ? res.course : c)));
        if (selectedCourse?.id === res.course.id) setSelectedCourse(res.course);
        showToast('Course updated successfully.');
      } else {
        const res = await apiRequest<{ course: CourseRecord }>('/courses', {
          method: 'POST',
          body: JSON.stringify(values),
        });
        setCourses((prev) => [res.course, ...prev]);
        showToast('Course created successfully.');
      }
      setModalOpen(false);
      setEditingCourse(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save course.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCourse = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/courses/${deleteTarget.id}`, { method: 'DELETE' });
      setCourses((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      if (selectedCourse?.id === deleteTarget.id) setSelectedCourse(null);
      setDeleteTarget(null);
      showToast('Course deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete course.');
    } finally {
      setDeleting(false);
    }
  };

  const persistCourseUpdate = async (
    course: CourseRecord,
    patch: Partial<Pick<CourseRecord, 'chapters' | 'resources'>>
  ) => {
    setSavingDetail(true);
    try {
      const res = await apiRequest<{ course: CourseRecord }>(`/courses/${course.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setCourses((prev) => prev.map((c) => (c.id === res.course.id ? res.course : c)));
      setSelectedCourse(res.course);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update course details.');
    } finally {
      setSavingDetail(false);
    }
  };

  const handleAddChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || !newChapterTitle.trim()) return;
    const chapter: CourseChapter = {
      id: `ch_${Date.now()}`,
      title: newChapterTitle.trim(),
      order: selectedCourse.chapters.length,
      topics: [],
    };
    setNewChapterTitle('');
    await persistCourseUpdate(selectedCourse, {
      chapters: [...selectedCourse.chapters, chapter],
    });
  };

  const handleAddTopic = async (chapterId: string) => {
    if (!selectedCourse) return;
    const title = (newTopicInputs[chapterId] || '').trim();
    if (!title) return;
    const chapters = selectedCourse.chapters.map((ch) =>
      ch.id === chapterId
        ? {
            ...ch,
            topics: [...ch.topics, { id: `top_${Date.now()}`, title, completed: false }],
          }
        : ch
    );
    setNewTopicInputs((prev) => ({ ...prev, [chapterId]: '' }));
    await persistCourseUpdate(selectedCourse, { chapters });
  };

  const handleToggleTopic = async (chapterId: string, topicId: string) => {
    if (!selectedCourse) return;
    const chapters = selectedCourse.chapters.map((ch) =>
      ch.id === chapterId
        ? {
            ...ch,
            topics: ch.topics.map((t) =>
              t.id === topicId ? { ...t, completed: !t.completed } : t
            ),
          }
        : ch
    );
    await persistCourseUpdate(selectedCourse, { chapters });
  };

  const handleDeleteChapter = async (chapterId: string) => {
    if (!selectedCourse) return;
    await persistCourseUpdate(selectedCourse, {
      chapters: selectedCourse.chapters.filter((ch) => ch.id !== chapterId),
    });
  };

  const handleToggleStudentEnrollment = async (studentId: string) => {
    if (!selectedCourse) return;
    const current = new Set(selectedCourse.studentIds || []);
    if (current.has(studentId)) current.delete(studentId);
    else current.add(studentId);

    setSavingDetail(true);
    try {
      const res = await apiRequest<{ course: CourseRecord }>(
        `/courses/${selectedCourse.id}/students`,
        {
          method: 'POST',
          body: JSON.stringify({ studentIds: Array.from(current) }),
        }
      );
      setCourses((prev) => prev.map((c) => (c.id === res.course.id ? res.course : c)));
      setSelectedCourse(res.course);
      showToast('Enrollment updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update enrollment.');
    } finally {
      setSavingDetail(false);
    }
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || !newResourceTitle.trim()) return;
    const resRef: CourseResourceRef = {
      id: `res_${Date.now()}`,
      title: newResourceTitle.trim(),
      type: newResourceType,
      ...(newResourceUrl.trim() ? { url: newResourceUrl.trim() } : {}),
    };
    setNewResourceTitle('');
    setNewResourceUrl('');
    await persistCourseUpdate(selectedCourse, {
      resources: [...(selectedCourse.resources || []), resRef],
    });
  };

  const handleDeleteResource = async (resId: string) => {
    if (!selectedCourse) return;
    await persistCourseUpdate(selectedCourse, {
      resources: (selectedCourse.resources || []).filter((r) => r.id !== resId),
    });
  };

  const enrolledCount = useMemo(
    () => courses.reduce((sum, c) => sum + (c.studentIds?.length || 0), 0),
    [courses]
  );

  // Course Details View
  if (selectedCourse) {
    const enrolledSet = new Set(selectedCourse.studentIds || []);
    const totalTopics = selectedCourse.chapters.reduce((s, ch) => s + ch.topics.length, 0);
    const doneTopics = selectedCourse.chapters.reduce(
      (s, ch) => s + ch.topics.filter((t) => t.completed).length,
      0
    );

    return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <button
          type="button"
          onClick={() => setSelectedCourse(null)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Courses
        </button>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4">
              {selectedCourse.thumbnailUrl ? (
                <img
                  src={selectedCourse.thumbnailUrl}
                  alt={selectedCourse.title}
                  className="h-20 w-28 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
              ) : (
                <div className="flex h-20 w-28 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/15 to-violet-500/15 border border-indigo-200/60 dark:border-indigo-800/50 text-indigo-600 dark:text-indigo-400">
                  <BookOpen className="h-7 w-7" />
                </div>
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${
                      STATUS_BADGE[selectedCourse.status] || STATUS_BADGE.active
                    }`}
                  >
                    {selectedCourse.status}
                  </span>
                  <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                    {selectedCourse.subject}
                  </span>
                </div>
                <h1 className="mt-1.5 text-xl font-bold text-slate-900 dark:text-slate-100">
                  {selectedCourse.title}
                </h1>
                <p className="mt-1 max-w-2xl text-xs text-slate-500 dark:text-slate-400">
                  {selectedCourse.description || 'No description provided.'}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Layers className="h-3.5 w-3.5" />
                    {selectedCourse.chapters.length} chapters ({doneTopics}/{totalTopics} topics done)
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" />
                    {selectedCourse.studentIds?.length || 0} students enrolled
                  </span>
                  {selectedCourse.startDate && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      {selectedCourse.startDate}
                      {selectedCourse.endDate ? ` → ${selectedCourse.endDate}` : ''}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setEditingCourse(selectedCourse);
                  setFormError(null);
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Edit2 className="h-3.5 w-3.5" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(selectedCourse)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-900/50 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          </div>

          <div className="mt-6 flex gap-1 border-b border-slate-200 dark:border-slate-800">
            {(['chapters', 'students', 'resources'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setDetailTab(tab)}
                className={`border-b-2 px-4 py-2.5 text-xs font-semibold capitalize transition-colors ${
                  detailTab === tab
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                }`}
              >
                {tab === 'chapters'
                  ? `Chapters & Topics (${selectedCourse.chapters.length})`
                  : tab === 'students'
                  ? `Enrolled Students (${selectedCourse.studentIds?.length || 0})`
                  : `Resources (${selectedCourse.resources?.length || 0})`}
              </button>
            ))}
          </div>

          <div className="pt-5">
            {detailTab === 'chapters' && (
              <div className="space-y-4">
                <form onSubmit={handleAddChapter} className="flex gap-2">
                  <input
                    type="text"
                    value={newChapterTitle}
                    onChange={(e) => setNewChapterTitle(e.target.value)}
                    placeholder="Add a new chapter title (e.g., Chapter 1: Introduction)…"
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingDetail || !newChapterTitle.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Chapter
                  </button>
                </form>

                {selectedCourse.chapters.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No chapters added yet. Start organizing your syllabus above.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {selectedCourse.chapters.map((ch, idx) => (
                      <div
                        key={ch.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {idx + 1}. {ch.title}
                          </h3>
                          <button
                            type="button"
                            onClick={() => handleDeleteChapter(ch.id)}
                            className="text-slate-400 hover:text-rose-600 p-1"
                            title="Delete chapter"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {ch.topics.length > 0 && (
                          <ul className="space-y-1.5">
                            {ch.topics.map((t) => (
                              <li key={t.id}>
                                <button
                                  type="button"
                                  onClick={() => handleToggleTopic(ch.id, t.id)}
                                  className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 hover:text-indigo-600"
                                >
                                  {t.completed ? (
                                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                                  ) : (
                                    <Circle className="h-4 w-4 text-slate-400 shrink-0" />
                                  )}
                                  <span className={t.completed ? 'line-through text-slate-400' : ''}>
                                    {t.title}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}

                        <div className="flex gap-2 pt-1">
                          <input
                            type="text"
                            value={newTopicInputs[ch.id] || ''}
                            onChange={(e) =>
                              setNewTopicInputs((prev) => ({
                                ...prev,
                                [ch.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddTopic(ch.id);
                              }
                            }}
                            placeholder="Add topic…"
                            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddTopic(ch.id)}
                            disabled={savingDetail}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100"
                          >
                            Add Topic
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {detailTab === 'students' && (
              <div className="space-y-3">
                {allStudents.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No students in your roster yet. Add students in the Students tab to enroll them here.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                    {allStudents.map((s) => {
                      const isEnrolled = enrolledSet.has(s.id);
                      return (
                        <div
                          key={s.id}
                          className="flex items-center justify-between gap-3 px-4 py-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {s.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {s.email} {s.studentCode ? `· ${s.studentCode}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={savingDetail}
                            onClick={() => handleToggleStudentEnrollment(s.id)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                              isEnrolled
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                : 'bg-indigo-600 text-white hover:bg-indigo-700'
                            }`}
                          >
                            {isEnrolled ? 'Enrolled' : 'Enroll'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {detailTab === 'resources' && (
              <div className="space-y-4">
                <form onSubmit={handleAddResource} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <input
                    type="text"
                    required
                    value={newResourceTitle}
                    onChange={(e) => setNewResourceTitle(e.target.value)}
                    placeholder="Resource title…"
                    className="sm:col-span-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                  <select
                    value={newResourceType}
                    onChange={(e) =>
                      setNewResourceType(e.target.value as 'link' | 'pdf' | 'note')
                    }
                    className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="link">Link</option>
                    <option value="pdf">PDF</option>
                    <option value="note">Note</option>
                  </select>
                  <input
                    type="url"
                    value={newResourceUrl}
                    onChange={(e) => setNewResourceUrl(e.target.value)}
                    placeholder="https://… (optional)"
                    className="sm:col-span-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingDetail}
                    className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </form>

                {(selectedCourse.resources || []).length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No resources attached to this course yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                    {(selectedCourse.resources || []).map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {r.type === 'pdf' ? (
                            <FileText className="h-4 w-4 text-rose-500 shrink-0" />
                          ) : r.type === 'note' ? (
                            <Sparkles className="h-4 w-4 text-violet-500 shrink-0" />
                          ) : (
                            <LinkIcon className="h-4 w-4 text-blue-500 shrink-0" />
                          )}
                          <div className="min-w-0">
                            {r.url ? (
                              <a
                                href={r.url}
                                target="_blank"
                                rel="noreferrer"
                                className="truncate text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline block"
                              >
                                {r.title}
                              </a>
                            ) : (
                              <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100 block">
                                {r.title}
                              </span>
                            )}
                            <span className="text-[10px] uppercase text-slate-400">{r.type}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteResource(r.id)}
                          className="text-slate-400 hover:text-rose-600 p-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>

        <CourseFormModal
          open={modalOpen}
          initialCourse={editingCourse}
          saving={saving}
          error={formError}
          onSubmit={handleSaveCourse}
          onClose={() => {
            setModalOpen(false);
            setEditingCourse(null);
          }}
        />

        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title="Delete Course"
          description={`Are you sure you want to delete "${deleteTarget?.title}"? Students will be unenrolled from this course, but their profiles will remain intact.`}
          confirmLabel="Delete Course"
          loading={deleting}
          onConfirm={handleDeleteCourse}
          onCancel={() => setDeleteTarget(null)}
        />
      </div>
    );
  }

  // Courses Grid View
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">My Courses</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {courses.length} course(s) · {enrolledCount} total enrollment(s)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchCourses}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingCourse(null);
              setFormError(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 shadow-sm"
          >
            <Plus className="h-4 w-4" />
            New Course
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

      {/* Search, Filter & Sort Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-sm">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search courses by title, subject, or description…"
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
          <option value="draft">Draft</option>
          <option value="completed">Completed</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs text-slate-700 dark:text-slate-200 focus:border-indigo-500 focus:outline-none"
        >
          <option value="newest">Sort: Recently Updated</option>
          <option value="title">Sort: Title (A–Z)</option>
          <option value="startDate">Sort: Start Date</option>
          <option value="students">Sort: Most Students</option>
        </select>
      </div>

      {/* Courses Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
            >
              <Skeleton width="100%" height={110} rounded="lg" />
              <Skeleton width="70%" height={16} />
              <Skeleton width="45%" height={12} />
            </div>
          ))}
        </div>
      ) : courses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-14 px-6 text-center">
          <BookOpen className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600 mb-3" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            No courses found
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Create your first course to organize chapters, students, and learning resources.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingCourse(null);
              setFormError(null);
              setModalOpen(true);
            }}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Create Course
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <article
              key={course.id}
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm hover:border-indigo-300 dark:hover:border-indigo-700 transition-all"
            >
              <button
                type="button"
                onClick={() => {
                  setSelectedCourse(course);
                  setDetailTab('chapters');
                }}
                className="relative h-36 w-full overflow-hidden bg-gradient-to-br from-indigo-600/15 via-violet-500/10 to-slate-100 dark:to-slate-950 text-left"
              >
                {course.thumbnailUrl ? (
                  <img
                    src={course.thumbnailUrl}
                    alt={course.title}
                    className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-indigo-500/60">
                    <BookOpen className="h-10 w-10" />
                  </div>
                )}
                <span
                  className={`absolute right-3 top-3 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold capitalize backdrop-blur-sm ${
                    STATUS_BADGE[course.status] || STATUS_BADGE.active
                  }`}
                >
                  {course.status}
                </span>
              </button>

              <div className="flex flex-1 flex-col p-4">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  {course.subject}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCourse(course);
                    setDetailTab('chapters');
                  }}
                  className="mt-1 text-left text-base font-bold text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 line-clamp-1"
                >
                  {course.title}
                </button>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 flex-1">
                  {course.description || 'No description added yet.'}
                </p>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-3">
                  <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {course.studentIds?.length || 0}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Layers className="h-3.5 w-3.5" />
                      {course.chapters?.length || 0}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCourse(course);
                        setFormError(null);
                        setModalOpen(true);
                      }}
                      title="Edit course"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(course)}
                      title="Delete course"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <CourseFormModal
        open={modalOpen}
        initialCourse={editingCourse}
        saving={saving}
        error={formError}
        onSubmit={handleSaveCourse}
        onClose={() => {
          setModalOpen(false);
          setEditingCourse(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Course"
        description={`Are you sure you want to delete "${deleteTarget?.title}"? Enrolled students will remain in your roster.`}
        confirmLabel="Delete Course"
        loading={deleting}
        onConfirm={handleDeleteCourse}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
