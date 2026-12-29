import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Sparkles,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Code2,
  BookOpen,
  ClipboardList,
  MessageSquare,
  ScrollText,
  Clock,
} from 'lucide-react';
import {
  MeetingSession,
  StructuredLectureNotes,
  TranscriptRecord,
} from '@teaching-workspace/shared';
import { apiRequest } from '../lib/api';

export const AiNotesPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [meetings, setMeetings] = useState<MeetingSession[]>([]);
  const [notesList, setNotesList] = useState<StructuredLectureNotes[]>([]);
  const [selectedMeetingId, setSelectedMeetingId] = useState(
    searchParams.get('meetingId') || ''
  );
  const [outputLanguage, setOutputLanguage] = useState<'en' | 'hi'>('en');
  const [activeNote, setActiveNote] = useState<StructuredLectureNotes | null>(null);
  const [activeTranscript, setActiveTranscript] = useState<TranscriptRecord | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const [meetRes, notesRes] = await Promise.all([
        apiRequest<{ meetings: MeetingSession[] }>('/meetings'),
        apiRequest<{ notes: StructuredLectureNotes[] }>('/notes'),
      ]);
      setMeetings(meetRes.meetings);
      setNotesList(notesRes.notes);
      if (!selectedMeetingId && meetRes.meetings.length > 0) {
        setSelectedMeetingId(meetRes.meetings[0].id);
      }
      if (!activeNote && notesRes.notes.length > 0) {
        await selectNote(notesRes.notes[0].id);
      }
    } catch {
      // Handled gracefully
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const selectNote = async (noteId: string) => {
    try {
      const res = await apiRequest<{
        note: StructuredLectureNotes;
        transcript: TranscriptRecord | null;
      }>(`/notes/${noteId}`);
      setActiveNote(res.note);
      setActiveTranscript(res.transcript);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load note details.');
    }
  };

  const handleGenerateNotes = async (forceRegenerate = false) => {
    if (!selectedMeetingId) {
      setError('Select a Google Meet lecture first.');
      return;
    }
    setGenerating(true);
    setError(null);
    setInfo(null);
    try {
      const res = await apiRequest<{
        note: StructuredLectureNotes;
        transcript?: TranscriptRecord;
        cached: boolean;
      }>('/notes/generate', {
        method: 'POST',
        body: JSON.stringify({
          meetingId: selectedMeetingId,
          outputLanguage,
          forceRegenerate,
        }),
      });
      setActiveNote(res.note);
      if (res.transcript) setActiveTranscript(res.transcript);
      setInfo(
        res.cached
          ? 'Loaded existing verified notes for this lecture.'
          : 'AI lecture notes generated and validated against the source transcript.'
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate AI notes.');
    } finally {
      setGenerating(false);
    }
  };

  const handleQueueBackground = async () => {
    if (!selectedMeetingId) return;
    setError(null);
    setInfo(null);
    try {
      await apiRequest('/notes/queue-pipeline', {
        method: 'POST',
        body: JSON.stringify({
          meetingId: selectedMeetingId,
          outputLanguage,
        }),
      });
      setInfo(
        'Background pipeline queued. You can close this tab; the server will process the transcript and generate notes automatically.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to queue background job.');
    }
  };

  const handleGeneratePdf = async () => {
    if (!activeNote) return;
    setGeneratingPdf(true);
    setError(null);
    try {
      await apiRequest('/pdfs/generate', {
        method: 'POST',
        body: JSON.stringify({ notesId: activeNote.id }),
      });
      navigate('/pdfs');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF generation failed.');
    } finally {
      setGeneratingPdf(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            AI Lecture Notes Engine
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Retrieve official Google Meet transcripts (or Whisper recording fallback) and generate structured, verified notes.
          </p>
        </div>
      </div>

      {/* Generator Controls */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4 items-end">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Select Lecture Session
            </label>
            <select
              value={selectedMeetingId}
              onChange={(e) => setSelectedMeetingId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            >
              <option value="">-- Choose a synced Google Meet --</option>
              {meetings.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} ({new Date(m.startTime).toLocaleDateString()})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Notes Output Language
            </label>
            <select
              value={outputLanguage}
              onChange={(e) => setOutputLanguage(e.target.value as 'en' | 'hi')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            >
              <option value="en">Professional English (Default)</option>
              <option value="hi">Hindi (Technical terms in English)</option>
            </select>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => handleGenerateNotes(false)}
              disabled={generating || !selectedMeetingId}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {generating ? 'Processing...' : 'Generate Notes'}
            </button>
            <button
              onClick={handleQueueBackground}
              disabled={!selectedMeetingId}
              title="Run in background"
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <Clock className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {info && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300 flex items-start gap-2.5">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{info}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
        {/* Saved Notes Sidebar */}
        <aside className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 h-fit">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Generated Notes ({notesList.length})
          </h2>
          {notesList.length === 0 ? (
            <p className="text-xs text-slate-400 py-3">No generated notes yet.</p>
          ) : (
            <div className="space-y-1.5">
              {notesList.map((n) => (
                <button
                  key={n.id}
                  onClick={() => selectNote(n.id)}
                  className={`w-full text-left rounded-lg p-2.5 text-xs transition ${
                    activeNote?.id === n.id
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 font-medium'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="truncate font-medium">{n.lectureInfo.title}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {n.lectureInfo.subject} • {n.outputLanguage.toUpperCase()}
                  </div>
                </button>
              ))}
            </div>
          )}
        </aside>

        {/* Structured Note Viewer */}
        <div className="lg:col-span-3 space-y-6">
          {!activeNote ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-12 text-center">
              <Sparkles className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                Select or generate lecture notes to view them here
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
              {/* Header & Actions */}
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between border-b border-slate-200 dark:border-slate-800 pb-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                      {activeNote.lectureInfo.title}
                    </h2>
                    <span className="rounded-full bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:text-indigo-300">
                      {activeNote.lectureInfo.subject}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Teacher: {activeNote.lectureInfo.teacherName} • Date:{' '}
                    {activeNote.lectureInfo.date} • Source Language:{' '}
                    {activeNote.sourceLanguage.toUpperCase()}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => setShowTranscript(!showTranscript)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <ScrollText className="h-3.5 w-3.5" />
                    {showTranscript ? 'Hide Transcript' : 'Verify Transcript'}
                  </button>
                  <button
                    onClick={handleGeneratePdf}
                    disabled={generatingPdf}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {generatingPdf ? 'Building PDF...' : 'Generate A4 PDF'}
                  </button>
                </div>
              </div>

              {/* Validation Report */}
              {activeNote.validationReport.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                  <p className="font-semibold">Transcript Verification Notes:</p>
                  <ul className="mt-1 list-disc pl-4 space-y-0.5">
                    {activeNote.validationReport.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Source Transcript Drawer */}
              {showTranscript && activeTranscript && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 max-h-64 overflow-y-auto">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    Original Preserved Transcript ({activeTranscript.source})
                  </div>
                  <pre className="whitespace-pre-wrap font-mono text-[11px] text-slate-600 dark:text-slate-400">
                    {activeTranscript.rawText}
                  </pre>
                </div>
              )}

              {/* Topics Covered */}
              {activeNote.topicsCovered.length > 0 && (
                <section className="space-y-3">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <BookOpen className="h-4 w-4 text-indigo-600" />
                    Topics Covered
                  </h3>
                  <div className="grid grid-cols-1 gap-3">
                    {activeNote.topicsCovered.map((t, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5"
                      >
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {t.mainTopic}
                        </div>
                        {t.subtopics.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {t.subtopics.map((s, i) => (
                              <span
                                key={i}
                                className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] text-slate-600 dark:text-slate-300"
                              >
                                {s}
                              </span>
                            ))}
                          </div>
                        )}
                        <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {t.explanation}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Detailed Notes */}
              {activeNote.detailedNotes.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Detailed Explanations &amp; Definitions
                  </h3>
                  {activeNote.detailedNotes.map((sec, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
                    >
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {sec.heading}
                      </h4>
                      {sec.definitions.length > 0 && (
                        <div className="space-y-1">
                          {sec.definitions.map((d, i) => (
                            <p key={i} className="text-xs text-slate-700 dark:text-slate-300">
                              <span className="font-semibold">{d.term}:</span> {d.definition}
                            </p>
                          ))}
                        </div>
                      )}
                      {sec.concepts.length > 0 && (
                        <ul className="list-disc pl-5 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                          {sec.concepts.map((c, i) => (
                            <li key={i}>{c}</li>
                          ))}
                        </ul>
                      )}
                      {sec.unclearMarkers.length > 0 && (
                        <div className="rounded bg-amber-50 dark:bg-amber-950/30 p-2 text-[11px] text-amber-700 dark:text-amber-300">
                          Unclear in transcript: {sec.unclearMarkers.join('; ')}
                        </div>
                      )}
                    </div>
                  ))}
                </section>
              )}

              {/* Programming Content */}
              {activeNote.programmingContent.length > 0 && (
                <section className="space-y-3">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <Code2 className="h-4 w-4 text-indigo-600" />
                    Programming Examples
                  </h3>
                  {activeNote.programmingContent.map((prog, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold">{prog.title}</span>
                        <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-mono uppercase">
                          {prog.language}
                        </span>
                      </div>
                      <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-xs text-slate-100">
                        {prog.sourceCode}
                      </pre>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {prog.explanation}
                      </p>
                      {prog.expectedOutput && (
                        <div className="rounded bg-slate-50 dark:bg-slate-800/60 p-2 font-mono text-[11px]">
                          Output: {prog.expectedOutput}
                        </div>
                      )}
                    </div>
                  ))}
                </section>
              )}

              {/* Revision Summary */}
              <section className="rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 p-4 space-y-2">
                <h3 className="text-sm font-semibold text-indigo-900 dark:text-indigo-200">
                  Quick Revision Summary
                </h3>
                <p className="text-xs leading-relaxed text-indigo-950 dark:text-indigo-200">
                  {activeNote.revisionSection.quickSummary}
                </p>
                {activeNote.revisionSection.keyTakeaways.length > 0 && (
                  <ul className="list-disc pl-5 text-xs text-indigo-900 dark:text-indigo-300 space-y-0.5">
                    {activeNote.revisionSection.keyTakeaways.map((k, i) => (
                      <li key={i}>{k}</li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Assignments & Student Questions */}
              {activeNote.assignments.length > 0 && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <ClipboardList className="h-4 w-4 text-indigo-600" />
                    Assignments Discussed
                  </h3>
                  <ul className="list-disc pl-5 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                    {activeNote.assignments.map((a, i) => (
                      <li key={i}>
                        {a.question}
                        {a.dueDate ? ` (Due: ${a.dueDate})` : ''}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {activeNote.studentQuestions.length > 0 && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <MessageSquare className="h-4 w-4 text-indigo-600" />
                    Student Questions
                  </h3>
                  <div className="space-y-2">
                    {activeNote.studentQuestions.map((q, i) => (
                      <div
                        key={i}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs"
                      >
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          Q: {q.question}
                        </p>
                        {q.teacherResponse && (
                          <p className="mt-1 text-slate-600 dark:text-slate-300">
                            A: {q.teacherResponse}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
