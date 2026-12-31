import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  Clock,
  Mic,
  MicOff,
  StopCircle,
  Play,
  Pause,
  Download,
  Trash2,
  RefreshCw,
  Check,
  X,
  Loader2,
  Maximize2,
  Minimize2,
  List,
} from 'lucide-react';
import {
  MeetingSession,
  StructuredLectureNotes,
  TranscriptRecord,
  TranscriptSegment,
  RecordingStatus,
} from '@teaching-workspace/shared';
import { apiRequest } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import jsPDF from 'jspdf';
import { Skeleton, SkeletonText, SkeletonCard } from '../components/ui/Skeleton';
import { PageLoader, PageError } from '../components/ui/PageLoader';

type SessionState = 'setup' | 'live' | 'completed';
type RecordingState = 'idle' | 'recording' | 'paused' | 'stopping' | 'error';
type TranscriptionStatus = 'waiting' | 'recording' | 'transcribing' | 'generating' | 'completed' | 'error';

type OutputTab = 'transcript' | 'notes' | 'keypoints' | 'actionitems';

const LANGUAGE_OPTIONS: Array<{ value: 'en' | 'hi'; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'Hindi (technical terms in English)' },
];

const CHUNK_INTERVAL_MS = 1000; // 1-second chunks for near-real-time upload

const TAB_DEFINITIONS: Array<{
  id: OutputTab;
  label: string;
  icon: React.ElementType;
}> = [
  { id: 'transcript', label: 'Live Transcript', icon: List },
  { id: 'notes', label: 'AI Notes', icon: BookOpen },
  { id: 'keypoints', label: 'Key Points', icon: List },
  { id: 'actionitems', label: 'Action Items', icon: ClipboardList },
];

export const AiNotesPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { userRecord, profile } = useAuth();

  const teacherUid = userRecord?.uid || 'dev-teacher';
  const teacherName = userRecord?.displayName || 'Teacher';

  // ---- Session state ----
  const [sessionState, setSessionState] = useState<SessionState>('setup');
  const [recordingState, setRecordingState] = useState<RecordingState>('idle');
  const [transcriptionStatus, setTranscriptionStatus] = useState<TranscriptionStatus>('waiting');

  // ---- Meeting selection ----
  const [meetings, setMeetings] = useState<MeetingSession[]>([]);
  const [selectedMeetingId, setSelectedMeetingId] = useState(searchParams.get('meetingId') || '');
  const [lectureTitle, setLectureTitle] = useState('');
  const [outputLanguage, setOutputLanguage] = useState<'en' | 'hi'>(
    (profile?.defaultNotesLanguage as 'en' | 'hi') || 'en'
  );

  // ---- Audio capture ----
  const [isAudioCapturing, setIsAudioCapturing] = useState(false);
  const [audioSource, setAudioSource] = useState<'tab' | 'mic' | 'none'>('none');
  const [captureError, setCaptureError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const chunkUploadTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingStartTimeRef = useRef<number | null>(null);
  const [recordingDuration, setRecordingDuration] = useState(0);

  // ---- Transcript ----
  const [transcriptSegments, setTranscriptSegments] = useState<TranscriptSegment[]>([]);
  const [fullTranscript, setFullTranscript] = useState('');
  const [transcriptSource, setTranscriptSource] = useState<'browser_recording' | 'google_meet' | null>(null);

  // ---- Notes ----
  const [notesList, setNotesList] = useState<StructuredLectureNotes[]>([]);
  const [activeNote, setActiveNote] = useState<StructuredLectureNotes | null>(null);
  const [activeTranscript, setActiveTranscript] = useState<TranscriptRecord | null>(null);
  const [outputTab, setOutputTab] = useState<OutputTab>('transcript');

  // ---- UI flags ----
  const [generating, setGenerating] = useState(false);
  [generating];
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // ---- Data loading states ----
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  // ---- Load meetings and existing notes ----
  const loadData = useCallback(async () => {
    setDataLoading(true);
    setDataError(null);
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
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to load data.');
    } finally {
      setDataLoading(false);
    }
  }, [selectedMeetingId]);

  const handleRetry = () => {
    loadData();
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  // ---- Audio capture: start ----
  const startAudioCapture = useCallback(async (source: 'tab' | 'mic') => {
    setCaptureError(null);
    setIsAudioCapturing(true);
    setAudioSource(source);
    try {
      let stream: MediaStream;
      if (source === 'tab') {
        try {
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: false,
            audio: true,
          });
        } catch {
          throw new Error('Tab audio capture was denied or not supported. Try microphone instead.');
        }
      } else {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      streamRef.current = stream;
      audioChunksRef.current = [];

      const recorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm',
      });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        setIsAudioCapturing(false);
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      };

      recorder.onerror = (err) => {
        setCaptureError(`Recorder error: ${err.error?.message || 'Unknown recorder error'}`);
        setIsAudioCapturing(false);
        setRecordingState('error');
      };

      recorder.start(CHUNK_INTERVAL_MS);
      recordingStartTimeRef.current = Date.now();
      setRecordingState('recording');
      setTranscriptionStatus('recording');

      // Periodically upload chunks to backend
      chunkUploadTimerRef.current = setInterval(async () => {
        if (audioChunksRef.current.length === 0) return;
        const chunk = audioChunksRef.current.shift();
        if (!chunk) return;
        try {
          const meetingId = selectedMeetingId || `browser_rec_${Date.now()}`;
          const recordingId = `rec_${meetingId}_${Date.now()}`;
          await apiRequest('/recordings/upload-chunk', {
            method: 'POST',
            body: JSON.stringify({
              recordingId,
              teacherUid,
              chunkIndex: 0,
              durationSeconds: Math.floor((Date.now() - (recordingStartTimeRef.current || 0)) / 1000),
            }),
          });
        } catch {
          // Chunk upload failures are non-fatal; chunks are buffered locally
          audioChunksRef.current.unshift(chunk);
        }
      }, 5000);

      // Track duration
      const durationInterval = setInterval(() => {
        if (recordingStartTimeRef.current) {
          setRecordingDuration(Math.floor((Date.now() - recordingStartTimeRef.current) / 1000));
        }
      }, 1000);
      streamRef.current.addEventListener('inactive', () => clearInterval(durationInterval));
    } catch (err) {
      setCaptureError(err instanceof Error ? err.message : 'Audio capture failed.');
      setIsAudioCapturing(false);
      setAudioSource('none');
      setRecordingState('error');
    }
  }, [selectedMeetingId, teacherUid]);

  // ---- Audio capture: stop ----
  const stopAudioCapture = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (chunkUploadTimerRef.current) {
      clearInterval(chunkUploadTimerRef.current);
      chunkUploadTimerRef.current = null;
    }
    setIsAudioCapturing(false);
    setRecordingState('stopping');
    setTranscriptionStatus('transcribing');
  }, []);

  // ---- Start recording (backend) + audio capture ----
  const handleStartTranscription = useCallback(async () => {
    if (!lectureTitle.trim()) {
      setError('Please enter a lecture title.');
      return;
    }
    if (!selectedMeetingId) {
      setError('Please select a Google Meet session.');
      return;
    }
    setError(null);
    setInfo(null);
    setGenerating(true);

    try {
      // Start backend recording record
      const recRes = await apiRequest<{ recording: { id: string } }>('/recordings/start', {
        method: 'POST',
        body: JSON.stringify({
          meetingId: selectedMeetingId,
          consentGiven: true,
        }),
      });
      const recordingId = recRes.recording.id;

      // Start audio capture
      await startAudioCapture('tab');

      setSessionState('live');
      setInfo('Recording started. Capture audio from your Google Meet tab.');
    } catch (err) {
      setGenerating(false);
      const msg = err instanceof Error ? err.message : 'Failed to start recording.';
      if (msg.includes('denied') || msg.includes('Tab audio')) {
        setCaptureError(msg);
        setError('Tab audio capture failed. You can try microphone capture instead.');
      } else {
        setError(msg);
      }
    } finally {
      setGenerating(false);
    }
  }, [lectureTitle, selectedMeetingId, startAudioCapture]);

  // ---- Microphone fallback ----
  const handleStartMicCapture = useCallback(async () => {
    setError(null);
    setGenerating(true);
    try {
      const recRes = await apiRequest<{ recording: { id: string } }>('/recordings/start', {
        method: 'POST',
        body: JSON.stringify({
          meetingId: selectedMeetingId || `mic_rec_${Date.now()}`,
          consentGiven: true,
        }),
      });
      await startAudioCapture('mic');
      setSessionState('live');
      setInfo('Recording from microphone. Speak clearly for best transcription.');
    } catch (err) {
      setGenerating(false);
      setError(err instanceof Error ? err.message : 'Microphone capture failed.');
    } finally {
      setGenerating(false);
    }
  }, [selectedMeetingId, startAudioCapture]);

  // ---- Stop recording and generate notes ----
  const handleStopAndGenerate = useCallback(async () => {
    setGenerating(true);
    setError(null);
    stopAudioCapture();

    try {
      // Finalize backend recording
      await apiRequest('/recordings/stop', {
        method: 'POST',
        body: JSON.stringify({
          recordingId: `rec_${selectedMeetingId}_${Date.now()}`,
          durationSeconds: recordingDuration,
        }),
      });

      // Generate notes via backend (triggers Whisper transcription + Gemini)
      const res = await apiRequest<{
        note: StructuredLectureNotes;
        transcript: TranscriptRecord;
        cached: boolean;
      }>('/notes/generate', {
        method: 'POST',
        body: JSON.stringify({
          meetingId: selectedMeetingId,
          outputLanguage,
          forceRegenerate: true,
        }),
      });

      setActiveNote(res.note);
      setActiveTranscript(res.transcript);
      setTranscriptSegments(res.transcript.segments);
      setFullTranscript(res.transcript.rawText);
      setTranscriptSource(res.transcript.source as 'browser_recording' | 'google_meet');
      setTranscriptionStatus('completed');
      setSessionState('completed');
      setInfo(
        res.cached
          ? 'Loaded existing notes for this lecture.'
          : 'Lecture transcribed and AI notes generated successfully.'
      );
    } catch (err) {
      setTranscriptionStatus('error');
      setError(err instanceof Error ? err.message : 'Failed to transcribe and generate notes.');
    } finally {
      setGenerating(false);
      setRecordingState('idle');
    }
  }, [selectedMeetingId, outputLanguage, recordingDuration, stopAudioCapture]);

  // ---- Handle pause/resume ----
  const handleTogglePause = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    if (recordingState === 'paused') {
      recorder.resume();
      setRecordingState('recording');
    } else {
      recorder.pause();
      setRecordingState('paused');
    }
  }, [recordingState]);

  // ---- Select existing note ----
  const selectNote = async (noteId: string) => {
    try {
      const res = await apiRequest<{
        note: StructuredLectureNotes;
        transcript: TranscriptRecord | null;
      }>(`/notes/${noteId}`);
      setActiveNote(res.note);
      setActiveTranscript(res.transcript ?? null);
      setFullTranscript(res.transcript?.rawText || '');
      setTranscriptSegments(res.transcript?.segments || []);
      setSessionState('completed');
      setTranscriptionStatus('completed');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load note.');
    }
  };

  // ---- Generate PDF client-side ----
  const handleGeneratePdf = useCallback(() => {
    if (!activeNote) return;
    setGeneratingPdf(true);
    try {
      const doc = new jsPDF();
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 40;
      let y = margin;

      const addSectionTitle = (title: string) => {
        if (y > pageHeight - 60) {
          doc.addPage();
          y = margin;
        }
        doc.setFontSize(16);
        doc.setTextColor(79, 70, 229);
        doc.setFont('helvetica', 'bold');
        doc.text(title, margin, y);
        y += 12;
        doc.setDrawColor(229, 231, 235);
        doc.line(margin, y, pageWidth - margin, y);
        y += 10;
      };

      const addBodyText = (text: string, size = 10, color = [75, 85, 99], bold = false) => {
        if (y > pageHeight - 40) {
          doc.addPage();
          y = margin;
        }
        doc.setFontSize(size);
        doc.setTextColor(color[0], color[1], color[2]);
        doc.setFont('helvetica', bold ? 'bold' : 'normal');
        const lines = doc.splitTextToSize(text, pageWidth - margin * 2);
        doc.text(lines, margin, y);
        y += lines.length * (size * 0.55) + 6;
      };

      const addBullet = (text: string) => {
        if (y > pageHeight - 40) {
          doc.addPage();
          y = margin;
        }
        doc.setFontSize(10);
        doc.setTextColor(75, 85, 99);
        doc.setFont('helvetica', 'normal');
        const lines = doc.splitTextToSize(`- ${text}`, pageWidth - margin * 2 - 10);
        doc.text(lines, margin + 10, y);
        y += lines.length * 5.5 + 4;
      };

      // Cover page
      doc.setFontSize(24);
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.text(activeNote.lectureInfo.title, margin, y);
      y += 20;
      doc.setFontSize(12);
      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'normal');
      doc.text(`Subject: ${activeNote.lectureInfo.subject}`, margin, y);
      y += 8;
      doc.text(`Teacher: ${teacherName}`, margin, y);
      y += 8;
      doc.text(`Date: ${activeNote.lectureInfo.date}`, margin, y);
      y += 8;
      if (activeNote.lectureInfo.duration) {
        doc.text(`Duration: ${activeNote.lectureInfo.duration}`, margin, y);
        y += 8;
      }
      y += 10;
      doc.setDrawColor(79, 70, 229);
      doc.line(margin, y, pageWidth - margin, y);
      y += 20;

      // Summary
      addSectionTitle('Summary');
      addBodyText(activeNote.revisionSection.quickSummary);

      // Key Takeaways
      if (activeNote.revisionSection.keyTakeaways.length > 0) {
        addSectionTitle('Key Takeaways');
        activeNote.revisionSection.keyTakeaways.forEach((k) => addBullet(k));
      }

      // Topics Covered
      if (activeNote.topicsCovered.length > 0) {
        addSectionTitle('Topics Covered');
        activeNote.topicsCovered.forEach((t) => {
          addBodyText(`• ${t.mainTopic}`, 11, [15, 23, 42], true);
          if (t.subtopics.length > 0) {
            t.subtopics.forEach((s) => addBullet(s));
          }
          addBodyText(t.explanation, 9, [100, 116, 139]);
        });
      }

      // Detailed Notes
      if (activeNote.detailedNotes.length > 0) {
        addSectionTitle('Detailed Notes');
        activeNote.detailedNotes.forEach((sec) => {
          addBodyText(sec.heading, 12, [15, 23, 42], true);
          sec.definitions.forEach((d) => {
            addBodyText(`${d.term}: ${d.definition}`, 9);
          });
          sec.concepts.forEach((c) => addBullet(c));
        });
      }

      // Key Points
      if (activeNote.revisionSection.importantPoints.length > 0) {
        addSectionTitle('Important Points');
        activeNote.revisionSection.importantPoints.forEach((p) => addBullet(p));
      }

      // Action Items
      if (activeNote.assignments.length > 0) {
        addSectionTitle('Action Items & Assignments');
        activeNote.assignments.forEach((a, idx) => {
          addBodyText(`${idx + 1}. ${a.question}`, 10, [15, 23, 42], true);
          if (a.dueDate) addBodyText(`Due: ${a.dueDate}`, 9, [100, 116, 139]);
        });
      }

      // Transcript
      if (fullTranscript) {
        doc.addPage();
        y = margin;
        addSectionTitle('Complete Transcript');
        const transcriptLines = doc.splitTextToSize(fullTranscript, pageWidth - margin * 2);
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(transcriptLines, margin, y);
      }

      // Footer with page numbers
      const totalPages = doc.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(150, 160, 175);
        doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin - 30, pageHeight - 25);
      }

      const fileName = `${activeNote.lectureInfo.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 60)}.pdf`;
      doc.save(fileName);
      setInfo('PDF downloaded successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF generation failed.');
    } finally {
      setGeneratingPdf(false);
    }
  }, [activeNote, teacherName]);

  // ---- Format duration ----
  const formatDuration = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  // ---- Derived data for tabs ----
  const keyPoints = activeNote
    ? [...activeNote.revisionSection.importantPoints, ...activeNote.revisionSection.keyTakeaways]
    : [];
  const actionItems = activeNote
    ? activeNote.assignments.map((a) => ({ question: a.question, dueDate: a.dueDate }))
    : [];

  // ---- Data loading / error states ----
  if (dataLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Page heading skeleton */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <Skeleton className="h-6 w-6" rounded="full" />
            <div className="flex-1">
              <Skeleton width="60%" height="1.5em" />
              <Skeleton width="40%" height="1em" className="mt-1" />
            </div>
          </div>
          <SkeletonText lines={1} />
        </div>

        {/* Session setup controls skeleton */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Skeleton className="h-4 w-4" rounded="full" />
            <Skeleton width="40%" height="1em" />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <Skeleton width="100%" height="1em" className="mb-2" />
              <Skeleton width="100%" height="3rem" />
            </div>
            <div>
              <Skeleton width="100%" height="1em" className="mb-2" />
              <Skeleton width="100%" height="3rem" />
            </div>
            <div className="lg:col-span-2">
              <Skeleton width="100%" height="1em" className="mb-2" />
              <Skeleton width="100%" height="3rem" />
              <Skeleton width="100%" height="1em" className="mt-2 text-xs" />
            </div>
          </div>

          <div className="mt-5 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
            <Skeleton width="100%" sm:w-72 height="3rem" />
            <Skeleton width="48" height="3rem" />
          </div>
        </section>

        {/* Previous sessions section skeleton */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Skeleton className="h-4 w-4" rounded="full" />
            <Skeleton width="50%" height="1em" />
          </div>
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <SkeletonCard key={i} className="h-20" />
            ))}
          </div>
        </section>
      </div>
    );
  }
  if (dataError) {
    return <PageError message={dataError} onRetry={handleRetry} />;
  }

  // ---- Render: Setup State ----
  if (sessionState === 'setup') {
    return (
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <Sparkles className="h-6 w-6 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              AI Lecture Assistant
            </h1>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Capture live lecture audio, transcribe with Whisper, and generate structured AI notes with one click.
          </p>
        </div>

        {/* New Session Card */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Play className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
              New Lecture Session
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-500 mb-1">
                Lecture Title
              </label>
              <input
                type="text"
                value={lectureTitle}
                onChange={(e) => setLectureTitle(e.target.value)}
                placeholder="e.g. Introduction to Machine Learning"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:border-indigo-500 dark:focus:border-indigo-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-500 mb-1">
                Output Language
              </label>
              <select
                value={outputLanguage}
                onChange={(e) => setOutputLanguage(e.target.value as 'en' | 'hi')}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:border-indigo-500 dark:focus:border-indigo-400"
              >
                {LANGUAGE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-500 mb-1">
                Google Meet Session
              </label>
              <select
                value={selectedMeetingId}
                onChange={(e) => setSelectedMeetingId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:border-indigo-500 dark:focus:border-indigo-400"
              >
                <option value="">-- Select a synced Google Meet --</option>
                {meetings.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({new Date(m.startTime).toLocaleDateString()})
                  </option>
                ))}
              </select>
              {meetings.length === 0 && (
                <p className="mt-1 text-xs text-slate-400">
                  No Google Meet sessions found. Create one in Live Classroom first.
                </p>
              )}
            </div>
          </div>

          <div className="mt-5 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
            <button
              onClick={handleStartTranscription}
              disabled={generating || !lectureTitle.trim() || !selectedMeetingId}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Starting…
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" /> Start Live Transcription
                </>
              )}
            </button>
            {audioSource !== 'none' && captureError && (
              <button
                onClick={handleStartMicCapture}
                disabled={generating || !selectedMeetingId}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <MicOff className="h-4 w-4" /> Use Microphone Instead
              </button>
            )}
          </div>
        </section>

        {/* Capture Error */}
        {captureError && (
          <div className="rounded-lg border border-rose-100 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/40 dark:bg-rose-950/20 dark:text-rose-600 flex items-start gap-2">
            <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
            <span>{captureError}</span>
          </div>
        )}

        {/* Error / Info */}
        {error && (
          <div className="rounded-lg border border-rose-100 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/40 dark:bg-rose-950/20 dark:text-rose-600 flex items-start gap-2">
            <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {info && (
          <div className="rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-xs text-emerald-700 dark:border-emerald-900/40 dark:bg-emerald-950/20 dark:text-emerald-600 flex items-start gap-2">
            <CheckCircle2 className="h-3 w-3 shrink-0 mt-0.5" />
            <span>{info}</span>
          </div>
        )}
      </div>
    );
  }

  // ---- Render: Live State ----
  if (sessionState === 'live') {
    const isPaused = recordingState === 'paused';

    return (
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-4 h-[calc(100vh-4rem)] flex flex-col">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              AI Lecture Assistant — Live
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lectureTitle} • {new Date().toLocaleDateString()}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSessionState('setup')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3 w-3" /> New Session
            </button>
            <button
              onClick={handleStopAndGenerate}
              disabled={generating}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {generating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Stopping…
                </>
              ) : (
                <>
                  <StopCircle className="h-3.5 w-3.5" /> Stop & Generate Notes
                </>
              )}
            </button>
          </div>
        </div>

        {/* Recording Status Bar */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 mb-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className={`h-2.5 w-2.5 rounded-full ${
                  recordingState === 'recording' ? 'bg-rose-500 animate-pulse' : 'bg-emerald-500'
                }`}
              />
              <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {recordingState === 'recording' ? 'Recording' : recordingState === 'paused' ? 'Paused' : 'Idle'}
              </span>
            </div>
            <div className="flex items-center gap-3 text-sm font-mono text-slate-900 dark:text-slate-100">
              <span>Duration:</span>
              <span>{formatDuration(recordingDuration)}</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {audioSource === 'tab' ? 'Tab Audio' : audioSource === 'mic' ? 'Microphone' : 'None'}
              </span>
              <button
                onClick={handleTogglePause}
                disabled={recordingState === 'idle'}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  recordingState === 'idle'
                    ? 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500 cursor-not-allowed'
                    : recordingState === 'paused'
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400 hover:bg-emberald-200'
                      : 'bg-rose-100 text-rose-700 dark:bg-rose-900/20 dark:text-rose-400 hover:bg-rose-200'
                }`}
              >
                {recordingState === 'idle' ? (
                  <span>Pause</span>
                ) : recordingState === 'paused' ? (
                  <>
                    <Play className="h-3 w-3 shrink-0" /> Resume
                  </>
                ) : (
                  <>
                    <Pause className="h-3 w-3 shrink-0" /> Pause
                  </>
                )}
              </button>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Transcription:&nbsp;
            </span>
            <span
              className={`text-xs font-medium capitalize ${
                transcriptionStatus === 'recording'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : transcriptionStatus === 'transcribing'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {transcriptionStatus}
            </span>
            {captureError && (
              <span className="text-xs text-rose-600 dark:text-rose-400">{captureError}</span>
            )}
          </div>
        </div>

        {/* Two-Column Live Workspace */}
        <div className="flex flex-col lg:flex-row gap-5 flex-1 min-h-0">
          {/* LEFT: Meeting & Recording Status */}
          <div className="lg:w-1/4 flex flex-col gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                Meeting Information
              </h3>
              <div className="space-y-3">
                <div className="flex items-start gap-2">
                  <div className="w-6 text-slate-400 shrink-0">
                    <Code2 className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {lectureTitle || 'Untitled Lecture'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Google Meet • {new Date(selectedMeetingId).toLocaleDateString()}
                    </div>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <div className="w-6 text-slate-400 shrink-0">
                    <Mic className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Audio Capture
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {audioSource === 'tab'
                        ? 'Capturing Google Meet tab audio'
                        : audioSource === 'mic'
                          ? 'Capturing microphone audio'
                          : 'Not capturing'}
                    </div>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <div className="w-6 text-slate-400 shrink-0">
                    <Clock className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Recording Duration
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDuration(recordingDuration)}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex-1 min-h-0">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                Controls
              </h3>
              <div className="space-y-2">
                <button
                  onClick={handleTogglePause}
                  disabled={recordingState === 'idle'}
                  className={`w-full flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition ${
                    recordingState === 'idle'
                      ? 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500 cursor-not-allowed'
                      : recordingState === 'paused'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-800/30 border border-emerald-200 dark:border-emerald-800/30'
                        : 'bg-rose-50 text-rose-700 dark:bg-rose-900/20 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-800/30 border border-rose-200 dark:border-rose-800/30'
                  }`}
                >
                  {recordingState === 'idle' ? (
                    <span>Pause Recording</span>
                  ) : recordingState === 'paused' ? (
                    <>
                      <Play className="h-3.5 w-3.5" /> Resume Recording
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5" /> Pause Recording
                    </>
                  )}
                </button>
                <button
                  onClick={handleStopAndGenerate}
                  disabled={generating}
                  className="w-full flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <StopCircle className="h-3.5 w-3.5" />}
                  Stop & Generate Notes
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT: Transcript & Notes Tabs */}
          <div className="lg:w-3/4 flex flex-col gap-4 min-h-0">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col flex-1 min-h-0">
              {/* Tabs */}
              <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
                {TAB_DEFINITIONS.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setOutputTab(tab.id)}
                      className={`flex items-center gap-2 px-4 py-3 text-xs font-medium border-b-2 transition ${
                        outputTab === tab.id
                          ? 'border-indigo-600 text-indigo-600 dark:border-indigo-500 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/10'
                          : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/30'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Tab Content */}
              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
                {outputTab === 'transcript' && (
                  <div className="space-y-3">
                    {fullTranscript ? (
                      <>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            Transcript ({transcriptSegments.length} segments)
                          </span>
                          <span className="text-xs text-slate-400 dark:text-slate-500">
                            Source: {transcriptSource || 'browser_recording'}
                          </span>
                        </div>
                        <div className="bg-slate-50 dark:bg-slate-950 rounded-lg p-3 font-mono text-xs whitespace-pre-wrap break-words text-slate-600 dark:text-slate-300 leading-relaxed">
                          {fullTranscript}
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-col items-center justify-center py-10 text-center">
                        <MicOff className="h-8 w-8 text-slate-300 dark:text-slate-600 mb-2" />
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                          Waiting for audio capture to begin…
                        </p>
                      </div>
                    )}
                  </div>
                )}
                {outputTab === 'notes' && (
                  <div className="space-y-4">
                    {activeNote ? (
                      <>
                        <div className="rounded-lg border border-indigo-100 bg-indigo-50 p-3 text-xs text-indigo-800 dark:border-indigo-900/40 dark:bg-indigo-950/20 dark:text-indigo-300">
                          {activeNote.validationReport.verifiedAgainstTranscript
                            ? 'Verified against source transcript.'
                            : 'Pending verification.'}
                        </div>
                        <div className="space-y-3">
                          {activeNote.topicsCovered.map((t, i) => (
                            <div key={i} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {t.mainTopic}
                              </div>
                              {t.subtopics.length > 0 && (
                                <div className="mt-1 flex flex-wrap gap-1.5">
                                  {t.subtopics.map((s, j) => (
                                    <span key={j} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                                      {s}
                                    </span>
                                  ))}
                                </div>
                              )}
                              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                                {t.explanation}
                              </p>
                            </div>
                          ))}
                          {activeNote.revisionSection.quickSummary && (
                            <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
                                Quick Summary
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                                {activeNote.revisionSection.quickSummary}
                              </p>
                            </div>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-col items-center justify-center py-10 text-center">
                        <Sparkles className="h-6 w-6 text-slate-300 dark:text-slate-600 mb-2" />
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                          AI notes will appear after transcription completes.
                        </p>
                      </div>
                    )}
                  </div>
                )}
                {outputTab === 'keypoints' && (
                  <div className="space-y-2">
                    {keyPoints.length > 0 ? (
                      keyPoints.map((p, i) => (
                        <div key={i} className="flex items-start gap-2 rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                          <div className="flex-shrink-0 mt-1">
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          </div>
                          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{p}</p>
                        </div>
                      ))
                    ) : (
                      <div className="flex flex-col items-center justify-center py-10 text-center">
                        <List className="h-6 w-6 text-slate-300 dark:text-slate-600 mb-2" />
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                          Key points will be extracted during note generation.
                        </p>
                      </div>
                    )}
                  </div>
                )}
                {outputTab === 'actionitems' && (
                  <div className="space-y-2">
                    {actionItems.length > 0 ? (
                      actionItems.map((item, i) => (
                        <div key={i} className="flex items-start gap-2 rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                          <div className="flex-shrink-0 mt-1">
                            <ClipboardList className="h-3.5 w-3.5 text-indigo-500" />
                          </div>
                          <div>
                            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                              {item.question}
                            </p>
                            {item.dueDate && (
                              <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                Due: {item.dueDate}
                              </p>
                            )}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="flex flex-col items-center justify-center py-10 text-center">
                        <ClipboardList className="h-6 w-6 text-slate-300 dark:text-slate-600 mb-2" />
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                          Action items will be identified during note generation.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between">
          {error && (
            <div className="rounded-lg border border-rose-100 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/40 dark:bg-rose-950/20 dark:text-rose-600 flex items-start gap-2">
              <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          {info && (
            <div className="rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-xs text-emerald-700 dark:border-emerald-900/40 dark:bg-emerald-950/20 dark:text-emerald-600 flex items-start gap-2">
              <CheckCircle2 className="h-3 w-3 shrink-0 mt-0.5" />
              <span>{info}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---- Render: Completed State ----
  if (sessionState === 'completed' && activeNote) {
    return (
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              AI Lecture Assistant — Completed
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {activeNote.lectureInfo.title} • Completed {new Date().toLocaleDateString()}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSessionState('setup')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3 w-3" /> New Session
            </button>
            <button
              onClick={handleGeneratePdf}
              disabled={generatingPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {generatingPdf ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Generating…
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </>
              )}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-100 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/40 dark:bg-rose-950/20 dark:text-rose-600 flex items-start gap-2">
            <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {info && (
          <div className="rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-xs text-emerald-700 dark:border-emerald-900/40 dark:bg-emerald-950/20 dark:text-emerald-600 flex items-start gap-2">
            <CheckCircle2 className="h-3 w-3 shrink-0 mt-0.5" />
            <span>{info}</span>
          </div>
        )}

        {/* Status badges */}
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-900/20 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
            <Check className="h-3 w-3" />
            Transcription Complete
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 dark:bg-indigo-900/20 px-2.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-400">
            <Check className="h-3 w-3" />
            AI Notes Generated
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-400">
            {formatDuration(activeNote.lectureInfo.duration ? parseInt(activeNote.lectureInfo.duration) : 0)}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left Column: Summary & Topics */}
          <div className="space-y-5">
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3 flex items-center gap-2">
                <BookOpen className="h-3.5 w-3.5 text-indigo-600" />
                Final Summary
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {activeNote.revisionSection.quickSummary}
              </p>
            </section>

            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3 flex items-center gap-2">
                <List className="h-3.5 w-3.5 text-indigo-600" />
                Key Takeaways
              </h2>
              <ul className="list-disc pl-5 space-y-1 text-sm text-slate-600 dark:text-slate-300">
                {activeNote.revisionSection.keyTakeaways.map((k, i) => (
                  <li key={i}>{k}</li>
                ))}
              </ul>
            </section>

            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3 flex items-center gap-2">
                <List className="h-3.5 w-3.5 text-indigo-600" />
                Topics Covered
              </h2>
              <div className="space-y-3">
                {activeNote.topicsCovered.map((t, i) => (
                  <div key={i} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t.mainTopic}
                    </div>
                    {t.subtopics.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {t.subtopics.map((s, j) => (
                          <span key={j} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                            {s}
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {t.explanation}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Right Column: Detailed Notes & Transcript */}
          <div className="space-y-5">
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex-1 min-h-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3 flex items-center gap-2">
                <Code2 className="h-3.5 w-3.5 text-indigo-600" />
                Detailed Notes
              </h2>
              <div className="space-y-4">
                {activeNote.detailedNotes.map((sec, i) => (
                  <div key={i} className="rounded-lg border border-slate-200 dark:border-slate-700 p-4 space-y-3">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                      {sec.heading}
                    </div>
                    {sec.definitions.length > 0 && (
                      <div className="space-y-1">
                        {sec.definitions.map((d, j) => (
                          <div key={j} className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {d.term}:
                            </span>{' '}
                            {d.definition}
                          </div>
                        ))}
                      </div>
                    )}
                    {sec.concepts.length > 0 && (
                      <ul className="list-disc pl-4 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                        {sec.concepts.map((c, j) => (
                          <li key={j}>{c}</li>
                        ))}
                      </ul>
                    )}
                    {sec.unclearMarkers.length > 0 && (
                      <div className="rounded bg-amber-50 dark:bg-amber-950/20 p-2 text-[11px] text-amber-700 dark:text-amber-500">
                        Unclear in transcript: {sec.unclearMarkers.join('; ')}
                      </div>
                    )}
                  </div>
                ))}
                {activeNote.detailedNotes.length === 0 && (
                  <p className="text-xs text-slate-500 text-center py-4">
                    No detailed notes available.
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex-1 min-h-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3 flex items-center gap-2">
                <MessageSquare className="h-3.5 w-3.5 text-indigo-600" />
                Complete Transcript
              </h2>
              <div className="bg-slate-50 dark:bg-slate-950 rounded-lg p-3 font-mono text-xs whitespace-pre-wrap break-words text-slate-600 dark:text-slate-300 leading-relaxed max-h-96 overflow-y-auto">
                {fullTranscript || 'No transcript available.'}
              </div>
              {activeTranscript && (
                <p className="mt-2 text-[10px] text-slate-500 dark:text-slate-500">
                  Source: {activeTranscript.source} • {activeTranscript.segments.length} segments
                </p>
              )}
            </section>
          </div>
        </div>

        {/* Action Items Section */}
        {actionItems.length > 0 && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center gap-2 mb-3">
              <ClipboardList className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Action Items & Assignments
              </h2>
            </div>
            <div className="space-y-2">
              {actionItems.map((item, i) => (
                <div key={i} className="flex items-start gap-2 rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                  <div className="flex-shrink-0 mt-1">
                    <span className="text-[10px] font-mono text-indigo-500">
                      {i + 1}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {item.question}
                  </p>
                  {item.dueDate && (
                    <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                      Due: {item.dueDate}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // Fallback
  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <p className="text-sm text-slate-500">Initializing AI Lecture Assistant...</p>
    </div>
  );
};
