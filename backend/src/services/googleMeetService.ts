import { google } from 'googleapis';
import {
  MeetingArtifact,
  MeetingSession,
  MeetingStatus,
} from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { getAuthorizedGoogleClient } from './googleAuthService';
import { AppError } from '../middleware/errorHandler';

function extractMeetCode(uri: string): string | undefined {
  const match = uri.match(/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/i);
  return match ? match[1].toLowerCase() : undefined;
}

function computeMeetingStatus(startIso: string, endIso: string): MeetingStatus {
  const now = Date.now();
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (now < start) return 'upcoming';
  if (now >= start && now <= end) return 'live';
  return 'ended';
}

export async function syncCalendarMeetings(uid: string): Promise<MeetingSession[]> {
  const auth = await getAuthorizedGoogleClient(uid);
  const calendar = google.calendar({ version: 'v3', auth });
  const db = getFirestoreDb();

  const timeMin = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const timeMax = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  const { data } = await calendar.events.list({
    calendarId: 'primary',
    timeMin,
    timeMax,
    singleEvents: true,
    orderBy: 'startTime',
    maxResults: 100,
  });

  const events = data.items || [];
  const synced: MeetingSession[] = [];
  const now = new Date().toISOString();

  for (const ev of events) {
    const meetUri =
      ev.hangoutLink ||
      ev.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video')?.uri;

    if (!meetUri || !ev.id) continue;

    const startTime = ev.start?.dateTime || ev.start?.date || now;
    const endTime = ev.end?.dateTime || ev.end?.date || startTime;
    const meetCode = extractMeetCode(meetUri);
    const docId = `${uid}_${ev.id}`;
    const docRef = db.collection('meetings').doc(docId);
    const existingSnap = await docRef.get();
    const existing = existingSnap.exists
      ? (existingSnap.data() as MeetingSession)
      : undefined;

    const session: MeetingSession = {
      id: docId,
      teacherUid: uid,
      calendarEventId: ev.id,
      meetCode,
      meetUri,
      meetSpaceName: existing?.meetSpaceName,
      title: ev.summary || 'Untitled Google Meet Lecture',
      description: ev.description || undefined,
      startTime,
      endTime,
      status: ev.status === 'cancelled' ? 'cancelled' : computeMeetingStatus(startTime, endTime),
      transcriptStatus: existing?.transcriptStatus || 'not_started',
      transcriptStatusMessage: existing?.transcriptStatusMessage,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    await docRef.set(session, { merge: true });
    synced.push(session);
  }

  return synced;
}

export async function checkMeetingArtifacts(
  uid: string,
  meetingId: string
): Promise<{ meeting: MeetingSession; artifact: MeetingArtifact }> {
  const db = getFirestoreDb();
  const meetingRef = db.collection('meetings').doc(meetingId);
  const meetingSnap = await meetingRef.get();

  if (!meetingSnap.exists) {
    throw new AppError('Meeting not found.', 404);
  }

  const meeting = meetingSnap.data() as MeetingSession;
  if (meeting.teacherUid !== uid) {
    throw new AppError('Forbidden.', 403);
  }

  const auth = await getAuthorizedGoogleClient(uid);
  const meetApi = google.meet({ version: 'v2', auth });
  const now = new Date().toISOString();

  let spaceName = meeting.meetSpaceName;
  if (!spaceName && meeting.meetCode) {
    try {
      const spaceResp = await meetApi.spaces.get({
        name: `spaces/${meeting.meetCode}`,
      });
      spaceName = spaceResp.data.name || undefined;
    } catch {
      // Space may not be accessible or meeting code differs
    }
  }

  let latestConferenceName: string | undefined;
  let transcriptResourceName: string | undefined;
  let transcriptDocsId: string | undefined;
  let recordingResourceName: string | undefined;
  let recordingDriveFileId: string | undefined;

  if (spaceName) {
    const confResp = await meetApi.conferenceRecords.list({
      filter: `space.name="${spaceName}"`,
      pageSize: 10,
    });
    const records = confResp.data.conferenceRecords || [];
    if (records.length > 0) {
      // Most recent conference record
      const latest = records[records.length - 1];
      latestConferenceName = latest.name || undefined;

      if (latestConferenceName) {
        const [transcriptsResp, recordingsResp] = await Promise.all([
          meetApi.conferenceRecords.transcripts
            .list({ parent: latestConferenceName })
            .catch(() => ({ data: { transcripts: [] } })),
          meetApi.conferenceRecords.recordings
            .list({ parent: latestConferenceName })
            .catch(() => ({ data: { recordings: [] } })),
        ]);

        const transcripts = transcriptsResp.data.transcripts || [];
        const activeTranscript = transcripts.find((t) => t.state === 'FILE_GENERATED') || transcripts[0];
        if (activeTranscript?.name) {
          transcriptResourceName = activeTranscript.name;
          transcriptDocsId = activeTranscript.docsDestination?.document || undefined;
        }

        const recordings = recordingsResp.data.recordings || [];
        const activeRecording = recordings.find((r) => r.state === 'FILE_GENERATED') || recordings[0];
        if (activeRecording?.name) {
          recordingResourceName = activeRecording.name;
          recordingDriveFileId = activeRecording.driveDestination?.file || undefined;
        }
      }
    }
  }

  const hasTranscript = Boolean(transcriptResourceName);
  const hasRecording = Boolean(recordingResourceName);

  const artifact: MeetingArtifact = {
    id: meetingId,
    meetingId,
    teacherUid: uid,
    conferenceRecordName: latestConferenceName,
    transcriptResourceName,
    transcriptDocsId,
    recordingResourceName,
    recordingDriveFileId,
    hasTranscript,
    hasRecording,
    detectedAt: now,
    updatedAt: now,
  };

  await db.collection('meetingArtifacts').doc(meetingId).set(artifact, { merge: true });

  let transcriptStatus = meeting.transcriptStatus;
  let transcriptStatusMessage = meeting.transcriptStatusMessage;

  if (hasTranscript) {
    transcriptStatus = 'transcript_available';
    transcriptStatusMessage = 'Official Google Meet transcript is ready.';
  } else if (hasRecording) {
    transcriptStatus = 'recording_fallback';
    transcriptStatusMessage =
      'Meet transcript unavailable; authorized recording detected for Whisper fallback.';
  } else {
    transcriptStatus = 'unavailable';
    transcriptStatusMessage =
      'No Google Meet transcript or recording found for this session yet.';
  }

  const updatedMeeting: MeetingSession = {
    ...meeting,
    meetSpaceName: spaceName,
    transcriptStatus,
    transcriptStatusMessage,
    updatedAt: now,
  };

  await meetingRef.set(updatedMeeting, { merge: true });
  return { meeting: updatedMeeting, artifact };
}

export async function listClassroomCourses(uid: string) {
  const auth = await getAuthorizedGoogleClient(uid);
  const classroom = google.classroom({ version: 'v1', auth });
  const { data } = await classroom.courses.list({
    teacherId: 'me',
    courseStates: ['ACTIVE'],
    pageSize: 50,
  });
  return data.courses || [];
}
