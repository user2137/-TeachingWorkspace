import { Router } from 'express';
import { z } from 'zod';
import { MeetingSession } from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

export const zoomRouter = Router();

const addMeetingSchema = z.object({
  zoomLink: z.string().min(1),
  title: z.string().optional(),
  startTime: z.string().datetime().optional(),
  endTime: z.string().datetime().optional(),
  agenda: z.string().optional(),
});

// Parse a Zoom meeting link (join URL or meet URL) and extract meeting info
function parseZoomLink(link: string): {
  meetingId?: string;
  joinUrl: string;
  meetCode?: string;
} {
  const trimmed = link.trim();
  // Common Zoom link formats:
  // https://zoom.us/j/1234567890?from=web#confset
  // https://us04web.zoom.us/j/1234567890
  // https://zoom.us/j/1234567890?pwd=...
  const jMatch = trimmed.match(/zoom\.us\/j\/(\d+)/i) || trimmed.match(/zoom\.com\/j\/(\d+)/i);
  const meetingId = jMatch ? jMatch[1] : undefined;
  const meetCode = meetingId ? `${meetingId.slice(0, 3)}-${meetingId.slice(3, 7)}-${meetingId.slice(7)}` : undefined;

  // Validate it's actually a zoom link
  if (!/zoom\.(us|com)/i.test(trimmed)) {
    throw new AppError('Please provide a valid Zoom meeting link.', 400, 'INVALID_ZOOM_LINK');
  }

  return { meetingId, joinUrl: trimmed, meetCode };
}

zoomRouter.post('/add', requireAuth, async (req, res, next) => {
  try {
    const { zoomLink, title, startTime, endTime, agenda } =
      addMeetingSchema.parse(req.body);
    const uid = req.user!.uid;

    const parsed = parseZoomLink(zoomLink);

    const db = getFirestoreDb();
    const now = new Date().toISOString();
    const meetingId = `zoom_pasted_${now.replace(/[:.]/g, '-')}_${uid.slice(0, 8)}`;

    const session: MeetingSession = {
      id: meetingId,
      teacherUid: uid,
      provider: 'zoom',
      meetCode: parsed.meetCode,
      meetUri: parsed.joinUrl,
      title: title || 'Pasted Zoom Meeting',
      description: agenda || undefined,
      startTime: startTime || now,
      endTime: endTime || new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      status: 'upcoming',
      transcriptStatus: 'not_started',
      createdAt: now,
      updatedAt: now,
    };

    await db.collection('meetings').doc(meetingId).set(session);
    res.json({ meeting: session });
  } catch (err) {
    next(err);
  }
});

zoomRouter.get('/meetings', requireAuth, async (req, res, next) => {
  try {
    const uid = req.user!.uid;
    const db = getFirestoreDb();
    const snap = await db
      .collection('meetings')
      .where('teacherUid', '==', uid)
      .where('provider', '==', 'zoom')
      .orderBy('startTime', 'desc')
      .limit(50)
      .get();

    const meetings = snap.docs.map((d) => d.data() as MeetingSession);
    res.json({ meetings });
  } catch (err) {
    next(err);
  }
});
