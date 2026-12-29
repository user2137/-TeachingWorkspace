import { google } from 'googleapis';
import crypto from 'crypto';
import {
  TranscriptRecord,
  TranscriptSegment,
} from '@teaching-workspace/shared';
import { env } from '../config/env';
import { getFirestoreDb } from '../config/firebase';
import { getAuthorizedGoogleClient } from './googleAuthService';
import { checkMeetingArtifacts } from './googleMeetService';
import { AppError } from '../middleware/errorHandler';
import { loadPdfBuffer, savePdfBuffer } from './pdfStorageService';

const WHISPER_CHUNK_DURATION_SEC = 300; // 5-minute chunks for long recordings
const WHISPER_MAX_RETRIES = 3;

export function detectTranscriptLanguage(
  text: string
): 'en' | 'hi' | 'hinglish' | 'unknown' {
  if (!text.trim()) return 'unknown';

  const devanagariMatches = text.match(/[\u0900-\u097F]/g) || [];
  const latinMatches = text.match(/[a-zA-Z]/g) || [];

  if (devanagariMatches.length > 20 && devanagariMatches.length > latinMatches.length * 0.4) {
    return 'hi';
  }

  // Common Hinglish conversational markers alongside English technical terms
  const hinglishMarkers =
    /\b(hai|hain|kya|kaise|samjhe|samjha|dekho|abhi|matlab|kyunki|lekin|agar|toh|yahan|wahan|isme|uska|karna|hota|hoti|nahi|haan|theek|accha|chalo|bhai|yaar|baat)\b/gi;
  const hinglishHits = text.match(hinglishMarkers) || [];

  if (devanagariMatches.length > 5 || hinglishHits.length >= 4) {
    return 'hinglish';
  }

  return 'en';
}

async function transcribeWithWhisperProvider(
  audioBuffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<{
  text: string;
  segments: Array<{ start: number; end: number; text: string }>;
}> {
  if (!env.WHISPER_API_KEY) {
    throw new AppError(
      'WHISPER_API_KEY is not configured on the server.',
      503,
      'WHISPER_NOT_CONFIGURED'
    );
  }

  const formData = new FormData();
  formData.append(
    'file',
    new Blob([new Uint8Array(audioBuffer)], { type: mimeType }),
    fileName
  );
  formData.append('model', 'whisper-1');
  formData.append('response_format', 'verbose_json');
  formData.append('language', ''); // Auto-detect

  let lastError: unknown;
  for (let attempt = 1; attempt <= WHISPER_MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(env.WHISPER_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.WHISPER_API_KEY}`,
        },
        body: formData,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new AppError(
          `Whisper transcription failed (${res.status}): ${errText}`,
          502,
          'WHISPER_FAILED'
        );
      }

      const data = (await res.json()) as {
        text: string;
        segments?: Array<{ start: number; end: number; text: string }>;
      };

      return {
        text: data.text || '',
        segments: data.segments || [],
      };
    } catch (err) {
      lastError = err;
      if (attempt < WHISPER_MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempt - 1)));
      }
    }
  }

  throw new AppError(
    `Whisper transcription failed after retries: ${
      lastError instanceof Error ? lastError.message : 'Unknown error'
    }`,
    502,
    'WHISPER_FAILED'
  );
}

export async function transcribeAudioBuffer(
  audioBuffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<TranscriptRecord> {
  const db = getFirestoreDb();

  const MAX_BUFFER_SIZE = 25 * 1024 * 1024; // 25MB per Whisper request

  let fullText = '';
  let allSegments: TranscriptSegment[] = [];

  if (audioBuffer.length <= MAX_BUFFER_SIZE) {
    const result = await transcribeWithWhisperProvider(audioBuffer, fileName, mimeType);
    fullText = result.text;
    allSegments = result.segments.map((s, idx) => ({
      speaker: 'Speaker',
      speakerRole: 'unknown',
      startTime: `${Math.floor(s.start)}s`,
      endTime: `${Math.floor(s.end)}s`,
      text: s.text.trim(),
    }));
  } else {
    // Chunk long recordings
    const chunkSize = MAX_BUFFER_SIZE;
    const numChunks = Math.ceil(audioBuffer.length / chunkSize);

    for (let i = 0; i < numChunks; i++) {
      const start = i * chunkSize;
      const end = Math.min(start + chunkSize, audioBuffer.length);
      const chunk = audioBuffer.slice(start, end);

      const result = await transcribeWithWhisperProvider(
        chunk,
        `${fileName}_part_${i + 1}`,
        mimeType
      );

      const offsetSeconds = i * WHISPER_CHUNK_DURATION_SEC;
      fullText += (i > 0 ? '\n' : '') + result.text;

      for (const seg of result.segments || []) {
        allSegments.push({
          speaker: 'Speaker',
          speakerRole: 'unknown',
          startTime: `${Math.floor(offsetSeconds + seg.start)}s`,
          endTime: `${Math.floor(offsetSeconds + seg.end)}s`,
          text: seg.text.trim(),
        });
      }
    }
  }

  if (!fullText.trim()) {
    throw new AppError(
      'Transcription returned no text. The audio may be silent or unclear.',
      422,
      'EMPTY_TRANSCRIPTION'
    );
  }

  const meetingId = fileName.replace(/\.[^/.]+$/, '').replace(/_part_\d+$/, '');
  const record: TranscriptRecord = {
    id: `${meetingId}_browser_recording_${Date.now()}`,
    meetingId,
    teacherUid: '', // Set by caller
    source: 'browser_recording',
    detectedLanguage: detectTranscriptLanguage(fullText),
    rawText: fullText,
    segments: allSegments,
    createdAt: new Date().toISOString(),
  };

  return record;
}

export async function storeTranscript(
  transcript: Omit<TranscriptRecord, 'id'> & { id?: string }
): Promise<TranscriptRecord> {
  const db = getFirestoreDb();
  const now = new Date().toISOString();
  const id = transcript.id || `transcript_${crypto.randomUUID()}`;

  const record: TranscriptRecord = {
    id,
    meetingId: transcript.meetingId,
    teacherUid: transcript.teacherUid,
    source: transcript.source,
    detectedLanguage: transcript.detectedLanguage,
    rawText: transcript.rawText,
    segments: transcript.segments,
    recordingId: transcript.recordingId,
    createdAt: now,
  };

  await db.collection('transcripts').doc(id).set(record);
  return record;
}

export async function retrieveOrFallbackTranscript(
  uid: string,
  meetingId: string
): Promise<TranscriptRecord> {
  const db = getFirestoreDb();

  // Check if we already retrieved and stored the raw transcript
  const existingSnap = await db
    .collection('transcripts')
    .where('meetingId', '==', meetingId)
    .where('teacherUid', '==', uid)
    .limit(1)
    .get();

  if (!existingSnap.empty) {
    return existingSnap.docs[0].data() as TranscriptRecord;
  }

  const { meeting, artifact } = await checkMeetingArtifacts(uid, meetingId);
  const auth = await getAuthorizedGoogleClient(uid);

  if (artifact.hasTranscript && artifact.transcriptResourceName) {
    const meetApi = google.meet({ version: 'v2', auth });
    const segments: TranscriptSegment[] = [];
    let pageToken: string | undefined;

    do {
      const resp = await meetApi.conferenceRecords.transcripts.entries.list({
        parent: artifact.transcriptResourceName,
        pageSize: 100,
        pageToken,
      });

      for (const entry of resp.data.transcriptEntries || []) {
        segments.push({
          speaker: entry.participant || 'Participant',
          speakerRole: 'unknown',
          startTime: entry.startTime || undefined,
          endTime: entry.endTime || undefined,
          text: entry.text || '',
        });
      }
      pageToken = resp.data.nextPageToken || undefined;
    } while (pageToken);

    const rawText = segments
      .map((s) => `[${s.startTime || '00:00'}] ${s.speaker}: ${s.text}`)
      .join('\n');

    if (!rawText.trim()) {
      throw new AppError(
        'Google Meet transcript exists but contains no entries yet.',
        404,
        'EMPTY_TRANSCRIPT'
      );
    }

    const record: TranscriptRecord = {
      id: `${meetingId}_meet`,
      meetingId,
      teacherUid: uid,
      source: 'google_meet',
      detectedLanguage: detectTranscriptLanguage(rawText),
      rawText,
      segments,
      createdAt: new Date().toISOString(),
    };

    await db.collection('transcripts').doc(record.id).set(record);
    return record;
  }

  // Whisper Fallback for authorized recordings
  if (artifact.hasRecording && artifact.recordingDriveFileId) {
    if (!env.WHISPER_API_KEY) {
      throw new AppError(
        'Google Meet transcript is unavailable. An authorized recording exists, but WHISPER_API_KEY is not configured on the server for fallback transcription.',
        422,
        'WHISPER_NOT_CONFIGURED'
      );
    }

    await db.collection('meetings').doc(meetingId).set(
      {
        transcriptStatus: 'transcribing_whisper',
        transcriptStatusMessage: 'Transcribing authorized recording via Whisper...',
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    const drive = google.drive({ version: 'v3', auth });
    const fileRes = await drive.files.get(
      { fileId: artifact.recordingDriveFileId, alt: 'media' },
      { responseType: 'arraybuffer' }
    );

    const audioBuffer = Buffer.from(fileRes.data as ArrayBuffer);
    const formData = new FormData();
    formData.append(
      'file',
      new Blob([new Uint8Array(audioBuffer)], { type: 'video/mp4' }),
      `${meeting.meetCode || meetingId}.mp4`
    );
    formData.append('model', 'whisper-1');
    formData.append('response_format', 'verbose_json');

    const whisperRes = await fetch(env.WHISPER_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.WHISPER_API_KEY}`,
      },
      body: formData,
    });

    if (!whisperRes.ok) {
      const errText = await whisperRes.text().catch(() => '');
      throw new AppError(
        `Whisper fallback transcription failed (${whisperRes.status}): ${errText}`,
        502,
        'WHISPER_FAILED'
      );
    }

    const whisperData = (await whisperRes.json()) as {
      text: string;
      segments?: Array<{ start: number; end: number; text: string }>;
    };

    const segments: TranscriptSegment[] = (whisperData.segments || []).map((s) => ({
      speaker: 'Speaker',
      speakerRole: 'unknown',
      startTime: `${Math.floor(s.start)}s`,
      endTime: `${Math.floor(s.end)}s`,
      text: s.text.trim(),
    }));

    const rawText = whisperData.text || segments.map((s) => s.text).join('\n');
    const record: TranscriptRecord = {
      id: `${meetingId}_whisper`,
      meetingId,
      teacherUid: uid,
      source: 'whisper_recording',
      detectedLanguage: detectTranscriptLanguage(rawText),
      rawText,
      segments,
      recordingId: artifact.recordingDriveFileId,
      createdAt: new Date().toISOString(),
    };

    await db.collection('transcripts').doc(record.id).set(record);
    return record;
  }

  throw new AppError(
    'Automatic notes cannot be generated because neither an official Google Meet transcript nor an authorized recording is available for this session.',
    404,
    'NO_TRANSCRIPT_OR_RECORDING'
  );
}

