import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  FileText,
  Download,
  Share2,
  Copy,
  Check,
  RefreshCw,
  Search,
  BookOpen,
  HelpCircle,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import {
  LectureAiNotesRecord,
  LiveLectureTranscriptSession,
  NotesGenerationMode,
} from '@teaching-workspace/shared';
import { apiRequest, getApiBaseUrl, getAuthToken } from '../lib/api';
import { Skeleton } from '../components/ui/Skeleton';

export const AiLectureNotesPage: React.FC = () => {
  const [lectures, setLectures] = useState<LiveLectureTranscriptSession[]>([]);
  const [notesList, setNotesList] = useState<LectureAiNotesRecord[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [mode, setMode] = useState<NotesGenerationMode>('detailed');
  const [activeNote, setActiveNote] = useState<LectureAiNotesRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [regenQuiz, setRegenQuiz] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'notes' | 'quiz'>('notes');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [lecRes, notesRes] = await Promise.all([
        apiRequest<{ lectures: LiveLectureTranscriptSession[] }>('/ai-notes/lectures'),
        apiRequest<{ notes: LectureAiNotesRecord[] }>('/ai-notes'),
      ]);
      setLectures(lecRes.lectures);
      setNotesList(notesRes.notes);
      if (lecRes.lectures.length > 0 && !selectedRoomId) {
        setSelectedRoomId(lecRes.lectures[0].roomId);
      }
      if (notesRes.notes.length > 0 && !activeNote) {
        setActiveNote(notesRes.notes[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load lecture notes.');
    } finally {
      setLoading(false);
    }
  }, [selectedRoomId, activeNote]);

  useEffect(() => {
    fetchData();
  }, []);

  const handleGenerate = async () => {
    if (!selectedRoomId) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await apiRequest<{ note: LectureAiNotesRecord }>('/ai-notes/generate', {
        method: 'POST',
        body: JSON.stringify({ roomId: selectedRoomId, mode, includeQuiz: true }),
      });
      setNotesList((prev) => [res.note, ...prev]);
      setActiveNote(res.note);
      setActiveTab('notes');
      showToast('AI lecture notes & quiz generated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate notes.');
    } finally {
      setGenerating(false);
    }
  };

  const handleRegenerateQuiz = async () => {
    if (!activeNote) return;
    setRegenQuiz(true);
    setError(null);
    try {
      const res = await apiRequest<{ note: LectureAiNotesRecord }>(
        `/ai-notes/${activeNote.id}/regenerate-quiz`,
        { method: 'POST', body: JSON.stringify({ questionCount: 5 }) }
      );
      setActiveNote(res.note);
      setNotesList((prev) => prev.map((n) => (n.id === res.note.id ? res.note : n)));
      showToast('Quiz regenerated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to regenerate quiz.');
    } finally {
      setRegenQuiz(false);
    }
  };

  const handleToggleShare = async () => {
    if (!activeNote) return;
    try {
      const res = await apiRequest<{ note: LectureAiNotesRecord }>(
        `/ai-notes/${activeNote.id}/share`,
        {
          method: 'POST',
          body: JSON.stringify({ shared: !activeNote.sharedWithStudents }),
        }
      );
      setActiveNote(res.note);
      setNotesList((prev) => prev.map((n) => (n.id === res.note.id ? res.note : n)));
      showToast(
        res.note.sharedWithStudents
          ? 'Notes shared with students.'
          : 'Student sharing disabled.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update sharing.');
    }
  };

  const handleExportPdf = async () => {
    if (!activeNote) return;
    try {
      const token = await getAuthToken();
      const res = await fetch(`${getApiBaseUrl()}/ai-notes/${activeNote.id}/pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Failed to export PDF.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeNote.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed.');
    }
  };

  const handleCopy = async () => {
    if (!activeNote) return;
    const text = [
      `# ${activeNote.title}`,
      '',
      activeNote.overview,
      '',
      '## Summary',
      activeNote.summary,
      '',
      '## Revision Summary',
      activeNote.revisionSummary,
    ].join('\n');
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const filteredTopics = useMemo(() => {
    if (!activeNote) return [];
    const q = search.trim().toLowerCase();
    if (!q) return activeNote.topics;
    return activeNote.topics.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.explanation.toLowerCase().includes(q) ||
        t.subtopics.some((s) => s.toLowerCase().includes(q))
    );
  }, [activeNote, search]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            AI Lecture Notes &amp; Quizzes
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Generate structured notes, revision guides, and quizzes from finalized Phase 4 transcripts
          </p>
        </div>
        <button
          type="button"
          onClick={fetchData}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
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

      {/* Generator Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-5">
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Select Transcribed Lecture
            </label>
            <select
              value={selectedRoomId}
              onChange={(e) => setSelectedRoomId(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs text-slate-900 dark:text-slate-100"
            >
              {lectures.length === 0 ? (
                <option value="">No transcribed lectures yet</option>
              ) : (
                lectures.map((l) => (
                  <option key={l.id} value={l.roomId}>
                    {l.title} ({l.segmentCount} segments · {l.status})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="sm:col-span-4">
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Notes Mode
            </label>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as NotesGenerationMode)}
              className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="quick">Quick Notes (Revision)</option>
              <option value="detailed">Detailed Notes (Comprehensive)</option>
              <option value="exam">Exam Preparation Notes</option>
            </select>
          </div>

          <div className="sm:col-span-3">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating || !selectedRoomId}
              className="h-9 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {generating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Generating…
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Generate Notes
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
        {/* Notes History Sidebar */}
        <aside className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Notes History ({notesList.length})
          </h2>
          {loading ? (
            <div className="space-y-2">
              <Skeleton width="100%" height={44} rounded="lg" />
              <Skeleton width="100%" height={44} rounded="lg" />
            </div>
          ) : notesList.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              No AI notes generated yet.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {notesList.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => setActiveNote(n)}
                    className={`w-full text-left rounded-xl border p-2.5 text-xs transition-colors ${
                      activeNote?.id === n.id
                        ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30'
                        : 'border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {n.title}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-500 uppercase">
                      {n.generationMode} · {new Date(n.createdAt).toLocaleDateString()}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {/* Active Note Viewer */}
        <div className="lg:col-span-3">
          {!activeNote ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-16 text-center">
              <FileText className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600 mb-3" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Select or generate lecture notes
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <span className="rounded-full bg-indigo-50 dark:bg-indigo-950/50 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-600 dark:text-indigo-300">
                    {activeNote.generationMode} notes
                  </span>
                  <h2 className="mt-1.5 text-xl font-bold text-slate-900 dark:text-slate-100">
                    {activeNote.title}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export PDF
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleShare}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      activeNote.sharedWithStudents
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'bg-indigo-600 text-white hover:bg-indigo-700'
                    }`}
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    {activeNote.sharedWithStudents ? 'Shared' : 'Share'}
                  </button>
                </div>
              </div>

              {/* Tabs & Search */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('notes')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      activeTab === 'notes'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Structured Notes
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('quiz')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      activeTab === 'quiz'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    Quiz ({activeNote.quiz?.length || 0})
                  </button>
                </div>

                {activeTab === 'notes' && (
                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search inside notes…"
                      className="h-8 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {activeTab === 'notes' ? (
                <div className="space-y-6 text-sm text-slate-700 dark:text-slate-300">
                  <section className="rounded-xl bg-slate-50 dark:bg-slate-950/60 p-4 space-y-1.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Overview &amp; Summary
                    </h3>
                    <p className="text-xs leading-relaxed">{activeNote.overview}</p>
                    <p className="text-xs leading-relaxed pt-1">{activeNote.summary}</p>
                  </section>

                  {filteredTopics.length > 0 && (
                    <section className="space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Topics Covered
                      </h3>
                      {filteredTopics.map((t, i) => (
                        <div
                          key={i}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5"
                        >
                          <h4 className="font-bold text-slate-900 dark:text-slate-100">
                            {t.title}
                          </h4>
                          {t.subtopics?.length > 0 && (
                            <p className="text-[11px] text-indigo-600 dark:text-indigo-400">
                              {t.subtopics.join(' · ')}
                            </p>
                          )}
                          <p className="text-xs leading-relaxed">{t.explanation}</p>
                        </div>
                      ))}
                    </section>
                  )}

                  {activeNote.definitions.length > 0 && (
                    <section className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Technical Definitions
                      </h3>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {activeNote.definitions.map((d, i) => (
                          <div
                            key={i}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs"
                          >
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {d.term}:{' '}
                            </span>
                            <span>{d.definition}</span>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {activeNote.importantPoints.length > 0 && (
                    <section className="rounded-xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                        Revision Summary
                      </h3>
                      <ul className="list-disc pl-5 space-y-1 text-xs">
                        {activeNote.importantPoints.map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                      {activeNote.revisionSummary && (
                        <p className="text-xs pt-1">{activeNote.revisionSummary}</p>
                      )}
                    </section>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleRegenerateQuiz}
                      disabled={regenQuiz}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${regenQuiz ? 'animate-spin' : ''}`} />
                      Regenerate Quiz
                    </button>
                  </div>

                  {(activeNote.quiz || []).length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">
                      No quiz questions generated for these notes yet.
                    </p>
                  ) : (
                    activeNote.quiz.map((q, idx) => (
                      <div
                        key={q.id || idx}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            Q{idx + 1}. {q.question}
                          </span>
                          <span className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] capitalize text-slate-600 dark:text-slate-300">
                            {q.difficulty}
                          </span>
                        </div>
                        <ul className="space-y-1">
                          {q.options.map((opt, oi) => (
                            <li
                              key={oi}
                              className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 ${
                                oi === q.correctAnswerIndex
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold'
                                  : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {oi === q.correctAnswerIndex && (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              )}
                              <span>{opt}</span>
                            </li>
                          ))}
                        </ul>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          <strong>Explanation:</strong> {q.explanation}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
