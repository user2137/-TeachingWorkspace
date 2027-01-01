import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Library,
  Search,
  LayoutGrid,
  List,
  Bookmark,
  Archive,
  ArchiveRestore,
  Trash2,
  ArrowLeft,
  Sparkles,
  FileText,
  MessageSquare,
  HelpCircle,
  Clock,
  Share2,
  Send,
  Plus,
  Copy,
  Check,
  RefreshCw,
  Loader2,
  CheckCircle2,
  Captions,
} from 'lucide-react';
import {
  CourseRecord,
  LectureAiNotesRecord,
  LectureAssistantMessage,
  LectureConversation,
  LectureLibraryItem,
  LectureMetadataRecord,
  LiveLectureTranscriptSession,
  LiveTranscriptSegment,
  PaginatedResponse,
} from '@teaching-workspace/shared';
import { apiRequest } from '../lib/api';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Skeleton } from '../components/ui/Skeleton';

interface LectureDetailResponse {
  session: LiveLectureTranscriptSession | null;
  meta: LectureMetadataRecord | null;
  segments: LiveTranscriptSegment[];
  notes: LectureAiNotesRecord[];
  conversations: LectureConversation[];
}

function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return '—';
  const m = Math.floor(sec / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${m % 60}m`;
  return `${m}m`;
}

function formatTs(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const SUGGESTED_PROMPTS = [
  'Summarize the main topics covered in this lecture.',
  'List all key definitions explained in this class.',
  'Explain the most difficult concept in simple terms.',
  'Give practical examples based on this lecture.',
];

export const LectureLibraryPage: React.FC = () => {
  const [lectures, setLectures] = useState<LectureLibraryItem[]>([]);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState('all');
  const [transcriptFilter, setTranscriptFilter] = useState('all');
  const [notesFilter, setNotesFilter] = useState('all');
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState('date');

  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [detail, setDetail] = useState<LectureDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<'overview' | 'transcript' | 'notes' | 'assistant' | 'quiz'>('overview');
  const [highlightedSegId, setHighlightedSegId] = useState<string | null>(null);

  // Overview edit state
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCourseId, setEditCourseId] = useState('');
  const [editTags, setEditTags] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // AI Assistant state
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<LectureAssistantMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const fetchLectures = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (courseFilter !== 'all') params.set('courseId', courseFilter);
      if (transcriptFilter !== 'all') params.set('hasTranscript', transcriptFilter);
      if (notesFilter !== 'all') params.set('hasNotes', notesFilter);
      params.set('archived', showArchived ? 'true' : 'false');
      params.set('sort', sortBy);
      params.set('pageSize', '100');

      const [lecRes, courseRes] = await Promise.all([
        apiRequest<PaginatedResponse<LectureLibraryItem>>(`/lectures?${params.toString()}`),
        apiRequest<PaginatedResponse<CourseRecord>>('/courses?pageSize=200').catch(() => ({
          items: [],
          total: 0,
          page: 1,
          pageSize: 200,
          totalPages: 1,
        })),
      ]);
      setLectures(lecRes.items);
      setCourses(courseRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load lecture library.');
    } finally {
      setLoading(false);
    }
  }, [search, courseFilter, transcriptFilter, notesFilter, showArchived, sortBy]);

  useEffect(() => {
    fetchLectures();
  }, [fetchLectures]);

  const openLecture = async (roomId: string) => {
    setSelectedRoomId(roomId);
    setDetailLoading(true);
    setDetailTab('overview');
    setActiveConvId(null);
    setMessages([]);
    try {
      const res = await apiRequest<LectureDetailResponse>(`/lectures/${encodeURIComponent(roomId)}`);
      setDetail(res);
      setEditTitle(res.meta?.title || res.session?.title || `Lecture (${roomId})`);
      setEditDesc(res.meta?.description || '');
      setEditCourseId(res.meta?.courseId || '');
      setEditTags((res.meta?.tags || []).join(', '));
      if (res.conversations.length > 0) {
        const firstConv = res.conversations[0];
        setActiveConvId(firstConv.id);
        const convRes = await apiRequest<{ messages: LectureAssistantMessage[] }>(
          `/lectures/${encodeURIComponent(roomId)}/assistant/conversations/${firstConv.id}`
        );
        setMessages(convRes.messages);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load lecture details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoomId) return;
    setSavingMeta(true);
    try {
      const tags = editTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await apiRequest<{ meta: LectureMetadataRecord }>(
        `/lectures/${encodeURIComponent(selectedRoomId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            title: editTitle.trim(),
            description: editDesc.trim(),
            courseId: editCourseId || null,
            tags,
          }),
        }
      );
      setDetail((prev) => (prev ? { ...prev, meta: res.meta } : prev));
      showToast('Lecture details saved.');
      fetchLectures();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save lecture.');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleToggleBookmark = async (roomId: string, current: boolean) => {
    try {
      const res = await apiRequest<{ meta: LectureMetadataRecord }>(
        `/lectures/${encodeURIComponent(roomId)}`,
        { method: 'PATCH', body: JSON.stringify({ bookmarked: !current }) }
      );
      setLectures((prev) =>
        prev.map((l) => (l.roomId === roomId ? { ...l, bookmarked: res.meta.bookmarked } : l))
      );
      if (detail && selectedRoomId === roomId) {
        setDetail({ ...detail, meta: res.meta });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update bookmark.');
    }
  };

  const handleToggleArchive = async (roomId: string, current: boolean) => {
    try {
      await apiRequest(`/lectures/${encodeURIComponent(roomId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ archived: !current }),
      });
      showToast(current ? 'Lecture restored.' : 'Lecture archived.');
      if (selectedRoomId === roomId) setSelectedRoomId(null);
      fetchLectures();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update archive status.');
    }
  };

  const handleToggleShare = async (field: 'sharedNotes' | 'sharedTranscript', value: boolean) => {
    if (!selectedRoomId) return;
    try {
      const res = await apiRequest<{ meta: LectureMetadataRecord }>(
        `/lectures/${encodeURIComponent(selectedRoomId)}/share`,
        { method: 'POST', body: JSON.stringify({ [field]: value }) }
      );
      setDetail((prev) => (prev ? { ...prev, meta: res.meta } : prev));
      showToast('Sharing permissions updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update sharing.');
    }
  };

  const handleDeleteLecture = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/lectures/${encodeURIComponent(deleteTarget)}`, {
        method: 'DELETE',
      });
      setDeleteTarget(null);
      if (selectedRoomId === deleteTarget) setSelectedRoomId(null);
      showToast('Lecture deleted safely.');
      fetchLectures();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete lecture.');
    } finally {
      setDeleting(false);
    }
  };

  const handleNewConversation = async () => {
    if (!selectedRoomId) return;
    const res = await apiRequest<{ conversation: LectureConversation }>(
      `/lectures/${encodeURIComponent(selectedRoomId)}/assistant/conversations`,
      { method: 'POST', body: JSON.stringify({ title: 'New Discussion' }) }
    );
    setDetail((prev) =>
      prev ? { ...prev, conversations: [res.conversation, ...prev.conversations] } : prev
    );
    setActiveConvId(res.conversation.id);
    setMessages([]);
  };

  const handleSendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? chatInput).trim();
    if (!text || !selectedRoomId) return;
    setSendingMsg(true);
    setError(null);

    try {
      let convId = activeConvId;
      if (!convId) {
        const convRes = await apiRequest<{ conversation: LectureConversation }>(
          `/lectures/${encodeURIComponent(selectedRoomId)}/assistant/conversations`,
          { method: 'POST', body: JSON.stringify({ title: text.slice(0, 60) }) }
        );
        convId = convRes.conversation.id;
        setActiveConvId(convId);
        setDetail((prev) =>
          prev ? { ...prev, conversations: [convRes.conversation, ...prev.conversations] } : prev
        );
      }

      const res = await apiRequest<{
        userMessage: LectureAssistantMessage;
        assistantMessage: LectureAssistantMessage;
      }>(
        `/lectures/${encodeURIComponent(selectedRoomId)}/assistant/conversations/${convId}/messages`,
        { method: 'POST', body: JSON.stringify({ message: text }) }
      );
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      if (!textOverride) setChatInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI Assistant failed to respond.');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleClearConversation = async () => {
    if (!selectedRoomId || !activeConvId) return;
    await apiRequest(
      `/lectures/${encodeURIComponent(selectedRoomId)}/assistant/conversations/${activeConvId}`,
      { method: 'DELETE' }
    );
    setDetail((prev) =>
      prev
        ? {
            ...prev,
            conversations: prev.conversations.filter((c) => c.id !== activeConvId),
          }
        : prev
    );
    setActiveConvId(null);
    setMessages([]);
  };

  const jumpToSegment = (segmentId?: string) => {
    if (!segmentId) return;
    setHighlightedSegId(segmentId);
    setDetailTab('transcript');
  };

  // ==================== LECTURE DETAILS WORKSPACE ====================
  if (selectedRoomId) {
    const latestNote = detail?.notes?.[0] || null;
    const quiz = latestNote?.quiz || [];
    const title = detail?.meta?.title || detail?.session?.title || `Lecture (${selectedRoomId})`;

    return (
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedRoomId(null)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-indigo-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Lecture Library
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleToggleBookmark(selectedRoomId, Boolean(detail?.meta?.bookmarked))}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                detail?.meta?.bookmarked
                  ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              {detail?.meta?.bookmarked ? 'Bookmarked' : 'Bookmark'}
            </button>
            <button
              type="button"
              onClick={() => handleToggleArchive(selectedRoomId, Boolean(detail?.meta?.archived))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {detail?.meta?.archived ? (
                <>
                  <ArchiveRestore className="h-3.5 w-3.5" />
                  Restore
                </>
              ) : (
                <>
                  <Archive className="h-3.5 w-3.5" />
                  Archive
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget(selectedRoomId)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-900/50 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        </div>

        {toast && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40 px-4 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            {toast}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/50 dark:bg-rose-950/30 px-4 py-2 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">{title}</h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {detail?.session?.startedAt ? new Date(detail.session.startedAt).toLocaleString() : ''}{' '}
              · {formatDuration(detail?.session?.durationSeconds || 0)} ·{' '}
              {detail?.segments?.length || 0} transcript segments
            </p>
          </div>

          <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-800">
            {(
              [
                { id: 'overview', label: 'Overview', icon: Library },
                { id: 'transcript', label: `Transcript (${detail?.segments?.length || 0})`, icon: Captions },
                { id: 'notes', label: 'AI Notes', icon: FileText },
                { id: 'assistant', label: 'AI Assistant', icon: Sparkles },
                { id: 'quiz', label: `Quiz (${quiz.length})`, icon: HelpCircle },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDetailTab(t.id)}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
                    detailTab === t.id
                      ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                      : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {detailLoading ? (
            <div className="space-y-3 py-6">
              <Skeleton width="60%" height={20} />
              <Skeleton width="100%" height={120} rounded="lg" />
            </div>
          ) : detailTab === 'overview' ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <form onSubmit={handleSaveMetadata} className="lg:col-span-2 space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Lecture Title
                  </label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Assign to Course
                    </label>
                    <select
                      value={editCourseId}
                      onChange={(e) => setEditCourseId(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    >
                      <option value="">Unassigned</option>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Tags (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={editTags}
                      onChange={(e) => setEditTags(e.target.value)}
                      placeholder="algorithms, trees, midterm"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingMeta}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {savingMeta ? 'Saving…' : 'Save Details'}
                </button>
              </form>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3 h-fit">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  <Share2 className="h-3.5 w-3.5" />
                  Student Sharing
                </h3>
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>Share AI Notes</span>
                  <input
                    type="checkbox"
                    checked={Boolean(detail?.meta?.sharedNotes)}
                    onChange={(e) => handleToggleShare('sharedNotes', e.target.checked)}
                  />
                </label>
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>Share Transcript</span>
                  <input
                    type="checkbox"
                    checked={Boolean(detail?.meta?.sharedTranscript)}
                    onChange={(e) => handleToggleShare('sharedTranscript', e.target.checked)}
                  />
                </label>
              </div>
            </div>
          ) : detailTab === 'transcript' ? (
            <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {(detail?.segments || []).length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-400">
                  No finalized transcript segments for this lecture.
                </p>
              ) : (
                detail!.segments.map((seg) => (
                  <div
                    key={seg.id}
                    className={`rounded-xl border p-3 text-xs transition-colors ${
                      highlightedSegId === seg.id
                        ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40'
                        : 'border-slate-100 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                        {seg.speaker}
                      </span>
                      <span className="font-mono text-slate-400">
                        {formatTs(seg.startTimestamp)}
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-200 leading-relaxed">{seg.text}</p>
                  </div>
                ))
              )}
            </div>
          ) : detailTab === 'notes' ? (
            !latestNote ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-xs text-slate-500">No AI notes generated for this lecture yet.</p>
                <Link
                  to="/ai-notes"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Generate in AI Notes
                </Link>
              </div>
            ) : (
              <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300">
                <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {latestNote.overview}
                </p>
                <p className="leading-relaxed">{latestNote.summary}</p>
                {latestNote.topics.map((t, i) => (
                  <div key={i} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                    <h4 className="font-bold text-slate-900 dark:text-slate-100">{t.title}</h4>
                    <p className="mt-1">{t.explanation}</p>
                  </div>
                ))}
              </div>
            )
          ) : detailTab === 'assistant' ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
              <div className="space-y-2 border-r border-slate-100 dark:border-slate-800 pr-3">
                <button
                  type="button"
                  onClick={handleNewConversation}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Chat
                </button>
                {(detail?.conversations || []).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={async () => {
                      setActiveConvId(c.id);
                      const res = await apiRequest<{ messages: LectureAssistantMessage[] }>(
                        `/lectures/${encodeURIComponent(selectedRoomId)}/assistant/conversations/${c.id}`
                      );
                      setMessages(res.messages);
                    }}
                    className={`w-full text-left rounded-lg px-2.5 py-2 text-xs truncate ${
                      activeConvId === c.id
                        ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {c.title}
                  </button>
                ))}
                {activeConvId && (
                  <button
                    type="button"
                    onClick={handleClearConversation}
                    className="w-full text-center text-[11px] text-rose-500 hover:underline pt-2"
                  >
                    Clear Conversation
                  </button>
                )}
              </div>

              <div className="lg:col-span-3 flex flex-col h-[460px]">
                <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                  {messages.length === 0 ? (
                    <div className="py-6 space-y-3">
                      <p className="text-xs text-slate-500 text-center">
                        Ask anything about this lecture. Answers are grounded in the actual transcript and AI notes.
                      </p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {SUGGESTED_PROMPTS.map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => handleSendMessage(p)}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 text-left text-xs text-slate-700 dark:text-slate-300 hover:border-indigo-400"
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-xl p-3 text-xs space-y-2 ${
                          m.role === 'user'
                            ? 'bg-indigo-600 text-white ml-10'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 mr-10'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] opacity-75">
                          <span className="font-semibold uppercase">{m.role}</span>
                          <span>{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                        {m.role === 'assistant' && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(m.content);
                                setCopiedMsgId(m.id);
                                setTimeout(() => setCopiedMsgId(null), 1500);
                              }}
                              className="inline-flex items-center gap-1 text-[10px] text-slate-500 hover:text-indigo-600"
                            >
                              {copiedMsgId === m.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                              Copy
                            </button>
                            {m.references?.map((ref, ri) => (
                              <button
                                key={ri}
                                type="button"
                                onClick={() => jumpToSegment(ref.segmentId)}
                                className="inline-flex items-center gap-1 rounded bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/25"
                              >
                                {typeof ref.timestamp === 'number' ? formatTs(ref.timestamp) : 'Ref'} ·{' '}
                                {ref.topic || 'Transcript'}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendMessage();
                  }}
                  className="mt-3 flex gap-2 border-t border-slate-100 dark:border-slate-800 pt-3"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Ask a question about this lecture…"
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={sendingMsg || !chatInput.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {sendingMsg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                    Ask
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {quiz.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-400">No quiz questions generated yet.</p>
              ) : (
                quiz.map((q, idx) => (
                  <div key={q.id || idx} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-2">
                    <p className="font-bold text-slate-900 dark:text-slate-100">
                      Q{idx + 1}. {q.question}
                    </p>
                    <ul className="space-y-1">
                      {q.options.map((opt, oi) => (
                        <li
                          key={oi}
                          className={`flex items-center gap-2 rounded px-2 py-1 ${
                            oi === q.correctAnswerIndex
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold'
                              : ''
                          }`}
                        >
                          {oi === q.correctAnswerIndex && <CheckCircle2 className="h-3.5 w-3.5" />}
                          {opt}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title="Delete Lecture"
          description="This will safely delete the lecture metadata, transcript segments, AI notes, and assistant conversations. Courses and student records will not be affected."
          confirmLabel="Delete Lecture"
          loading={deleting}
          onConfirm={handleDeleteLecture}
          onCancel={() => setDeleteTarget(null)}
        />
      </div>
    );
  }

  // ==================== LECTURE LIBRARY LIST / GRID ====================
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Lecture Library</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Centralized archive of transcribed lectures, AI notes, quizzes, and your AI Lecture Assistant
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowArchived((a) => !a)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
              showArchived
                ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            {showArchived ? 'Viewing Archived' : 'Archived'}
          </button>
          <button
            type="button"
            onClick={fetchLectures}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filters & View Toggle */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-sm">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search lectures by title, course, or tag…"
            className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 text-xs"
          />
        </div>
        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
        >
          <option value="all">All Courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
        <select
          value={transcriptFilter}
          onChange={(e) => setTranscriptFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
        >
          <option value="all">Transcript: Any</option>
          <option value="true">Has Transcript</option>
          <option value="false">No Transcript</option>
        </select>
        <select
          value={notesFilter}
          onChange={(e) => setNotesFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
        >
          <option value="all">AI Notes: Any</option>
          <option value="true">Has AI Notes</option>
          <option value="false">No AI Notes</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
        >
          <option value="date">Sort: Newest</option>
          <option value="title">Sort: Title</option>
          <option value="duration">Sort: Duration</option>
        </select>
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`rounded p-1.5 ${viewMode === 'grid' ? 'bg-indigo-600 text-white' : 'text-slate-500'}`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`rounded p-1.5 ${viewMode === 'list' ? 'bg-indigo-600 text-white' : 'text-slate-500'}`}
          >
            <List className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} width="100%" height={140} rounded="lg" />
          ))}
        </div>
      ) : lectures.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-14 text-center">
          <Library className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600 mb-3" />
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No lectures found
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Start a LiveKit classroom and enable transcription to build your Lecture Library.
          </p>
        </div>
      ) : (
        <div
          className={
            viewMode === 'grid'
              ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'
              : 'space-y-3'
          }
        >
          {lectures.map((lec) => (
            <div
              key={lec.roomId}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm hover:border-indigo-300 dark:hover:border-indigo-700 transition-all space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openLecture(lec.roomId)}
                  className="text-left min-w-0 flex-1"
                >
                  {lec.courseName && (
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      {lec.courseName}
                    </span>
                  )}
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 hover:text-indigo-600 truncate">
                    {lec.title}
                  </h3>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleBookmark(lec.roomId, lec.bookmarked)}
                  className={`p-1 rounded ${
                    lec.bookmarked ? 'text-amber-500' : 'text-slate-300 hover:text-slate-500'
                  }`}
                >
                  <Bookmark className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {new Date(lec.date).toLocaleDateString()} · {formatDuration(lec.durationSeconds)}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
                <span
                  className={`rounded-full px-2 py-0.5 ${
                    lec.hasTranscript
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                  }`}
                >
                  {lec.hasTranscript ? `Transcript (${lec.segmentCount})` : 'No Transcript'}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 ${
                    lec.hasAiNotes
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                  }`}
                >
                  {lec.hasAiNotes ? `AI Notes · ${lec.quizCount} Quiz` : 'No AI Notes'}
                </span>
                {(lec.sharedNotes || lec.sharedTranscript) && (
                  <span className="rounded-full bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300 px-2 py-0.5">
                    Shared
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
