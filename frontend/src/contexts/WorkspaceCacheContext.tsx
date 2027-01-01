import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import {
  CodeProject,
  DashboardSummary,
  GeneratedPdfRecord,
  MeetingSession,
  StructuredLectureNotes,
  TranscriptRecord,
  TranscriptSegment,
} from '@teaching-workspace/shared';
import { apiRequest, getApiBaseUrl, getAuthToken } from '../lib/api';

export type { DashboardSummary };

export type PdfFilter = 'all' | 'generated' | 'manual';
export type NotesSessionState = 'setup' | 'live' | 'completed';
export type NotesOutputTab = 'transcript' | 'notes' | 'keypoints' | 'actionitems';

interface WorkspaceCacheContextValue {
  // Dashboard cache
  dashboardSummary: DashboardSummary | null;
  dashboardLoaded: boolean;
  dashboardLoading: boolean;
  dashboardError: string | null;
  loadDashboard: (force?: boolean) => Promise<void>;

  // PDFs cache
  pdfs: GeneratedPdfRecord[];
  setPdfs: React.Dispatch<React.SetStateAction<GeneratedPdfRecord[]>>;
  pdfsLoaded: boolean;
  pdfsLoading: boolean;
  pdfsError: string | null;
  pdfSearch: string;
  setPdfSearch: React.Dispatch<React.SetStateAction<string>>;
  pdfFilter: PdfFilter;
  setPdfFilter: React.Dispatch<React.SetStateAction<PdfFilter>>;
  loadPdfs: (force?: boolean) => Promise<void>;
  getCachedPdfBlobUrl: (pdfId: string) => Promise<string>;
  peekCachedPdfBlobUrl: (pdfId: string) => string | null;
  prefetchPdf: (pdfId: string) => void;

  // AI Notes cache
  meetings: MeetingSession[];
  setMeetings: React.Dispatch<React.SetStateAction<MeetingSession[]>>;
  notesList: StructuredLectureNotes[];
  setNotesList: React.Dispatch<React.SetStateAction<StructuredLectureNotes[]>>;
  notesLoaded: boolean;
  notesLoading: boolean;
  notesError: string | null;
  loadNotesData: (force?: boolean) => Promise<void>;

  activeNote: StructuredLectureNotes | null;
  setActiveNote: React.Dispatch<React.SetStateAction<StructuredLectureNotes | null>>;
  activeTranscript: TranscriptRecord | null;
  setActiveTranscript: React.Dispatch<React.SetStateAction<TranscriptRecord | null>>;
  selectedMeetingId: string;
  setSelectedMeetingId: React.Dispatch<React.SetStateAction<string>>;
  notesSessionState: NotesSessionState;
  setNotesSessionState: React.Dispatch<React.SetStateAction<NotesSessionState>>;
  notesOutputTab: NotesOutputTab;
  setNotesOutputTab: React.Dispatch<React.SetStateAction<NotesOutputTab>>;
  fullTranscript: string;
  setFullTranscript: React.Dispatch<React.SetStateAction<string>>;
  transcriptSegments: TranscriptSegment[];
  setTranscriptSegments: React.Dispatch<React.SetStateAction<TranscriptSegment[]>>;
  transcriptSource: 'browser_recording' | 'google_meet' | null;
  setTranscriptSource: React.Dispatch<
    React.SetStateAction<'browser_recording' | 'google_meet' | null>
  >;
}

const WorkspaceCacheContext = createContext<WorkspaceCacheContextValue | null>(null);

export const WorkspaceCacheProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  // ---- Dashboard state ----
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary | null>(null);
  const [dashboardLoaded, setDashboardLoaded] = useState(false);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (force = false) => {
      if (dashboardLoaded && !force) return;
      setDashboardLoading(true);
      setDashboardError(null);
      try {
        const data = await apiRequest<DashboardSummary>('/dashboard/summary');
        setDashboardSummary(data);
        setDashboardLoaded(true);
      } catch (err) {
        setDashboardError(err instanceof Error ? err.message : 'Failed to load dashboard.');
      } finally {
        setDashboardLoading(false);
      }
    },
    [dashboardLoaded]
  );

  // ---- PDFs state & blob cache ----
  const [pdfs, setPdfs] = useState<GeneratedPdfRecord[]>([]);
  const [pdfsLoaded, setPdfsLoaded] = useState(false);
  const [pdfsLoading, setPdfsLoading] = useState(false);
  const [pdfsError, setPdfsError] = useState<string | null>(null);
  const [pdfSearch, setPdfSearch] = useState('');
  const [pdfFilter, setPdfFilter] = useState<PdfFilter>('all');
  const pdfBlobCacheRef = useRef<Map<string, string>>(new Map());
  const pdfInflightRef = useRef<Map<string, Promise<string>>>(new Map());

  const peekCachedPdfBlobUrl = useCallback((pdfId: string) => {
    return pdfBlobCacheRef.current.get(pdfId) ?? null;
  }, []);

  const getCachedPdfBlobUrl = useCallback(async (pdfId: string): Promise<string> => {
    const existing = pdfBlobCacheRef.current.get(pdfId);
    if (existing) return existing;

    const inflight = pdfInflightRef.current.get(pdfId);
    if (inflight) return inflight;

    const promise = (async () => {
      const token = await getAuthToken();
      const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${getApiBaseUrl()}/pdfs/${pdfId}/view`, { headers });
      if (!res.ok) throw new Error('Failed to fetch PDF');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      pdfBlobCacheRef.current.set(pdfId, url);
      return url;
    })().finally(() => {
      pdfInflightRef.current.delete(pdfId);
    });

    pdfInflightRef.current.set(pdfId, promise);
    return promise;
  }, []);

  const prefetchPdf = useCallback(
    (pdfId: string) => {
      if (pdfBlobCacheRef.current.has(pdfId) || pdfInflightRef.current.has(pdfId)) return;
      getCachedPdfBlobUrl(pdfId).catch(() => undefined);
    },
    [getCachedPdfBlobUrl]
  );

  const loadPdfs = useCallback(
    async (force = false) => {
      if (pdfsLoaded && !force) return;
      setPdfsLoading(true);
      setPdfsError(null);
      try {
        const res = await apiRequest<{ pdfs: GeneratedPdfRecord[] }>('/pdfs');
        setPdfs(res.pdfs);
        setPdfsLoaded(true);
      } catch (err) {
        setPdfsError(err instanceof Error ? err.message : 'Failed to load PDFs.');
      } finally {
        setPdfsLoading(false);
      }
    },
    [pdfsLoaded]
  );

  // ---- AI Notes state ----
  const [meetings, setMeetings] = useState<MeetingSession[]>([]);
  const [notesList, setNotesList] = useState<StructuredLectureNotes[]>([]);
  const [notesLoaded, setNotesLoaded] = useState(false);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);

  const [activeNote, setActiveNote] = useState<StructuredLectureNotes | null>(null);
  const [activeTranscript, setActiveTranscript] = useState<TranscriptRecord | null>(null);
  const [selectedMeetingId, setSelectedMeetingId] = useState('');
  const [notesSessionState, setNotesSessionState] = useState<NotesSessionState>('setup');
  const [notesOutputTab, setNotesOutputTab] = useState<NotesOutputTab>('transcript');
  const [fullTranscript, setFullTranscript] = useState('');
  const [transcriptSegments, setTranscriptSegments] = useState<TranscriptSegment[]>([]);
  const [transcriptSource, setTranscriptSource] = useState<
    'browser_recording' | 'google_meet' | null
  >(null);

  const loadNotesData = useCallback(
    async (force = false) => {
      if (notesLoaded && !force) return;
      setNotesLoading(true);
      setNotesError(null);
      try {
        const [meetRes, notesRes] = await Promise.all([
          apiRequest<{ meetings: MeetingSession[] }>('/meetings'),
          apiRequest<{ notes: StructuredLectureNotes[] }>('/notes'),
        ]);
        setMeetings(meetRes.meetings);
        setNotesList(notesRes.notes);
        setSelectedMeetingId((prev) =>
          prev || (meetRes.meetings.length > 0 ? meetRes.meetings[0].id : '')
        );
        setNotesLoaded(true);
      } catch (err) {
        setNotesError(err instanceof Error ? err.message : 'Failed to load data.');
      } finally {
        setNotesLoading(false);
      }
    },
    [notesLoaded]
  );

  return (
    <WorkspaceCacheContext.Provider
      value={{
        dashboardSummary,
        dashboardLoaded,
        dashboardLoading,
        dashboardError,
        loadDashboard,
        pdfs,
        setPdfs,
        pdfsLoaded,
        pdfsLoading,
        pdfsError,
        pdfSearch,
        setPdfSearch,
        pdfFilter,
        setPdfFilter,
        loadPdfs,
        getCachedPdfBlobUrl,
        peekCachedPdfBlobUrl,
        prefetchPdf,
        meetings,
        setMeetings,
        notesList,
        setNotesList,
        notesLoaded,
        notesLoading,
        notesError,
        loadNotesData,
        activeNote,
        setActiveNote,
        activeTranscript,
        setActiveTranscript,
        selectedMeetingId,
        setSelectedMeetingId,
        notesSessionState,
        setNotesSessionState,
        notesOutputTab,
        setNotesOutputTab,
        fullTranscript,
        setFullTranscript,
        transcriptSegments,
        setTranscriptSegments,
        transcriptSource,
        setTranscriptSource,
      }}
    >
      {children}
    </WorkspaceCacheContext.Provider>
  );
};

export function useWorkspaceCache(): WorkspaceCacheContextValue {
  const ctx = useContext(WorkspaceCacheContext);
  if (!ctx) {
    throw new Error('useWorkspaceCache must be used within WorkspaceCacheProvider');
  }
  return ctx;
}
