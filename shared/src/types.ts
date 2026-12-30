export type UserRole = 'teacher' | 'student';

export interface UserRecord {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface TeacherProfile {
  uid: string;
  institutionName?: string;
  department?: string;
  subjects: string[];
  defaultNotesLanguage: 'en' | 'hi';
  autoGenerateNotes: boolean;
  autoUploadToDrive: boolean;
  driveFolderId?: string;
  updatedAt: string;
}

export interface GoogleIntegration {
  uid: string;
  googleEmail: string;
  connected: boolean;
  scopes: string[];
  hasRefreshToken: boolean;
  tokenExpiresAt?: string;
  calendarConnected: boolean;
  meetConnected: boolean;
  driveConnected: boolean;
  classroomConnected: boolean;
  updatedAt: string;
}

export type MeetingStatus = 'upcoming' | 'live' | 'ended' | 'cancelled';
export type RecordingStatus =
  | 'not_started'
  | 'consent_required'
  | 'recording'
  | 'paused'
  | 'stopping'
  | 'uploading'
  | 'uploaded'
  | 'failed'
  | 'deleted';
export type TranscriptProcessingStatus =
  | 'not_started'
  | 'checking_artifacts'
  | 'transcript_available'
  | 'recording_fallback'
  | 'transcribing_whisper'
  | 'generating_notes'
  | 'generating_pdf'
  | 'completed'
  | 'unavailable'
  | 'failed';

export type MeetingProvider = 'google' | 'zoom';

export interface MeetingSession {
  id: string;
  teacherUid: string;
  provider?: MeetingProvider;
  calendarEventId?: string;
  meetSpaceName?: string;
  meetCode?: string;
  meetUri: string;
  title: string;
  subject?: string;
  description?: string;
  startTime: string;
  endTime: string;
  status: MeetingStatus;
  recordingStatus?: RecordingStatus;
  recordingId?: string;
  recordingDurationSeconds?: number;
  transcriptStatus: TranscriptProcessingStatus;
  transcriptStatusMessage?: string;
  classroomCourseId?: string;
  classroomCourseName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MeetingArtifact {
  id: string;
  meetingId: string;
  teacherUid: string;
  conferenceRecordName?: string;
  transcriptResourceName?: string;
  transcriptDocsId?: string;
  recordingResourceName?: string;
  recordingDriveFileId?: string;
  hasTranscript: boolean;
  hasRecording: boolean;
  detectedAt: string;
  updatedAt: string;
}

export interface TranscriptSegment {
  speaker?: string;
  speakerRole?: 'teacher' | 'student' | 'unknown';
  startTime?: string;
  endTime?: string;
  text: string;
}

export interface TranscriptRecord {
  id: string;
  meetingId: string;
  teacherUid: string;
  source: 'google_meet' | 'whisper_recording' | 'browser_recording';
  detectedLanguage: 'en' | 'hi' | 'hinglish' | 'unknown';
  rawText: string;
  segments: TranscriptSegment[];
  recordingId?: string;
  createdAt: string;
}

export interface RecordingRecord {
  id: string;
  meetingId: string;
  teacherUid: string;
  status: RecordingStatus;
  storagePath: string;
  fileName: string;
  fileSizeBytes: number;
  durationSeconds: number;
  mimeType: string;
  consentGiven: boolean;
  consentTimestamp?: string;
  uploadCompletedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StructuredLectureNotes {
  id: string;
  meetingId: string;
  transcriptId: string;
  teacherUid: string;
  outputLanguage: 'en' | 'hi';
  sourceLanguage: 'en' | 'hi' | 'hinglish' | 'unknown';
  lectureInfo: {
    title: string;
    subject: string;
    date: string;
    duration?: string;
    teacherName: string;
  };
  topicsCovered: Array<{
    mainTopic: string;
    subtopics: string[];
    explanation: string;
    transcriptRefs: string[];
  }>;
  detailedNotes: Array<{
    heading: string;
    definitions: Array<{ term: string; definition: string }>;
    concepts: string[];
    stepByStepSolutions: string[];
    examples: string[];
    unclearMarkers: string[];
    transcriptRefs: string[];
  }>;
  programmingContent: Array<{
    language: string;
    title: string;
    sourceCode: string;
    explanation: string;
    expectedOutput?: string;
    importantSyntax: string[];
    commonErrors: string[];
    transcriptRefs: string[];
  }>;
  mathematics: Array<{
    title: string;
    formula: string;
    derivation?: string;
    solvedExample?: string;
    transcriptRefs: string[];
  }>;
  revisionSection: {
    importantPoints: string[];
    keyTakeaways: string[];
    quickSummary: string;
  };
  assignments: Array<{
    question: string;
    dueDate?: string;
    notes?: string;
    transcriptRefs: string[];
  }>;
  studentQuestions: Array<{
    question: string;
    teacherResponse?: string;
    timestamp?: string;
  }>;
  validationReport: {
    verifiedAgainstTranscript: boolean;
    warnings: string[];
  };
  createdAt: string;
  updatedAt: string;
}

export type PdfUploadSource = 'ai' | 'manual';

export interface GeneratedPdfRecord {
  id: string;
  notesId?: string;
  meetingId?: string;
  teacherUid: string;
  title: string;
  subject: string;
  fileName: string;
  storagePath: string;
  driveFileId?: string;
  driveWebViewLink?: string;
  fileSizeBytes: number;
  pageCount: number;
  uploadSource: PdfUploadSource;
  createdAt: string;
}

export type SupportedLanguage =
  | 'c'
  | 'cpp'
  | 'python'
  | 'java'
  | 'javascript'
  | 'typescript'
  | 'go'
  | 'rust'
  | 'html'
  | 'css'
  | 'json'
  | 'xml'
  | 'markdown'
  | 'php'
  | 'ruby';

export interface CodeFile {
  name: string;
  language: SupportedLanguage;
  content: string;
}

export interface CodeProject {
  id: string;
  teacherUid: string;
  meetingId?: string;
  title: string;
  description?: string;
  language: SupportedLanguage;
  files: CodeFile[];
  activeFileName: string;
  stdin: string;
  lastOutput?: string;
  lastError?: string;
  lastExecutionTimeMs?: number;
  lastMemoryKb?: number;
  shareId?: string;
  createdAt: string;
  updatedAt: string;
}

export type ShareVisibility = 'public_link' | 'restricted_students';

export interface SharedDocument {
  id: string;
  shareId: string;
  teacherUid: string;
  resourceType: 'pdf' | 'code';
  resourceId: string;
  title: string;
  visibility: ShareVisibility;
  allowedEmails: string[];
  classroomCourseId?: string;
  expiresAt?: string;
  revoked: boolean;
  viewCount: number;
  downloadCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StudentRecord {
  id: string;
  teacherUid: string;
  email: string;
  name: string;
  classroomCourseId?: string;
  createdAt: string;
}

export interface AssignmentRecord {
  id: string;
  teacherUid: string;
  meetingId?: string;
  title: string;
  description: string;
  dueDate?: string;
  classroomCourseId?: string;
  createdAt: string;
}

export interface WhiteboardRecord {
  id: string;
  teacherUid: string;
  meetingId?: string;
  title: string;
  background: 'blank' | 'grid';
  elementsJson: string;
  thumbnailDataUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export type BackgroundJobType =
  | 'detect_artifacts'
  | 'retrieve_transcript'
  | 'whisper_transcribe'
  | 'generate_notes'
  | 'generate_pdf'
  | 'upload_drive';

export type BackgroundJobStatus = 'queued' | 'running' | 'completed' | 'failed';

export interface BackgroundJob {
  id: string;
  type: BackgroundJobType;
  teacherUid: string;
  meetingId: string;
  idempotencyKey: string;
  status: BackgroundJobStatus;
  attempts: number;
  maxAttempts: number;
  nextRunAt: string;
  lastError?: string;
  resultId?: string;
  createdAt: string;
  updatedAt: string;
}

export type AiAnalysisMode = 'quick' | 'deep' | 'explain';

export type AiFindingSeverity =
  | 'Critical'
  | 'High'
  | 'Medium'
  | 'Low'
  | 'Informational';

export type AiFindingCategory =
  | 'Input Validation'
  | 'Logical Error'
  | 'Missing Error Handling'
  | 'Code Quality'
  | 'Security';

export type AiFindingCertainty =
  | 'confirmed_error'
  | 'potential_bug'
  | 'style_suggestion';

export interface AiCodeFinding {
  id: string;
  title: string;
  severity: AiFindingSeverity;
  category: AiFindingCategory;
  certainty: AiFindingCertainty;
  fileName: string;
  startLine: number;
  endLine: number;
  problem: string;
  whyItMatters: string;
  suggestedCorrection: string;
  correctedSnippet?: string;
  expectedBehavior?: string;
  confidence: number;
}

export interface AiCodeExplanation {
  overview: string;
  stepByStep: Array<{
    fileName: string;
    lineRange: string;
    explanation: string;
  }>;
  variablesAndFunctions: Array<{
    name: string;
    role: string;
  }>;
  inputOutputFlow: string;
}

export interface AiCodeAnalysisResult {
  mode: AiAnalysisMode;
  projectHash: string;
  summary: string;
  findings: AiCodeFinding[];
  explanation?: AiCodeExplanation;
  cached: boolean;
  analyzedAt: string;
}
