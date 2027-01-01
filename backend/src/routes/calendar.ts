import { Router } from 'express';
import crypto from 'crypto';
import {
  calendarEventCreateSchema,
  CalendarEventRecord,
  calendarEventUpdateSchema,
  CourseRecord,
  PaginatedResponse,
} from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { env } from '../config/env';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

export const calendarRouter = Router();

calendarRouter.use(requireAuth);

function parsePagination(query: Record<string, unknown>) {
  const page = Math.max(1, Number.parseInt(String(query.page ?? '1'), 10) || 1);
  const pageSize = Math.min(200, Math.max(1, Number.parseInt(String(query.pageSize ?? '100'), 10) || 100));
  return { page, pageSize };
}

function buildMeetingLink(roomId: string): string {
  const frontendBase = env.FRONTEND_URL.split(',')[0].trim().replace(/\/+$/, '');
  return `${frontendBase}/join/${roomId}`;
}

function findConflict(
  events: CalendarEventRecord[],
  startMs: number,
  endMs: number,
  excludeId?: string
): CalendarEventRecord | undefined {
  return events.find((e) => {
    if (e.id === excludeId) return false;
    if (e.status === 'cancelled') return false;
    const eStart = new Date(e.startTime).getTime();
    const eEnd = new Date(e.endTime).getTime();
    if (Number.isNaN(eStart) || Number.isNaN(eEnd)) return false;
    return startMs < eEnd && endMs > eStart;
  });
}

calendarRouter.get('/', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const from = String(req.query.from ?? '').trim();
    const to = String(req.query.to ?? '').trim();
    const courseId = String(req.query.courseId ?? '').trim();
    const status = String(req.query.status ?? '').trim().toLowerCase();
    const search = String(req.query.search ?? '').trim().toLowerCase();
    const { page, pageSize } = parsePagination(req.query as Record<string, unknown>);

    const snap = await db
      .collection('calendarEvents')
      .where('teacherUid', '==', uid)
      .limit(500)
      .get();

    let events = snap.docs.map((d) => d.data() as CalendarEventRecord);

    if (from) {
      const fromMs = new Date(from).getTime();
      if (!Number.isNaN(fromMs)) {
        events = events.filter((e) => new Date(e.endTime).getTime() >= fromMs);
      }
    }
    if (to) {
      const toMs = new Date(to).getTime();
      if (!Number.isNaN(toMs)) {
        events = events.filter((e) => new Date(e.startTime).getTime() <= toMs);
      }
    }
    if (courseId && courseId !== 'all') {
      events = events.filter((e) => e.courseId === courseId);
    }
    if (status && ['scheduled', 'live', 'completed', 'cancelled'].includes(status)) {
      events = events.filter((e) => e.status === status);
    }
    if (search) {
      events = events.filter(
        (e) =>
          e.title.toLowerCase().includes(search) ||
          (e.courseTitle || '').toLowerCase().includes(search) ||
          (e.subject || '').toLowerCase().includes(search) ||
          (e.description || '').toLowerCase().includes(search)
      );
    }

    events.sort(
      (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
    );

    const total = events.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const items = events.slice((safePage - 1) * pageSize, safePage * pageSize);

    const payload: PaginatedResponse<CalendarEventRecord> = {
      items,
      total,
      page: safePage,
      pageSize,
      totalPages,
    };

    res.json(payload);
  } catch (err) {
    next(err);
  }
});

calendarRouter.get('/:id', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const id = String(req.params.id);

    const snap = await db.collection('calendarEvents').doc(id).get();
    if (!snap.exists) {
      throw new AppError('Calendar event not found.', 404, 'EVENT_NOT_FOUND');
    }
    const event = snap.data() as CalendarEventRecord;
    if (event.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }
    res.json({ event });
  } catch (err) {
    next(err);
  }
});

calendarRouter.post('/', async (req, res, next) => {
  try {
    const parsed = calendarEventCreateSchema.parse(req.body);
    const db = getFirestoreDb();
    const uid = req.user!.uid;

    const startDate = new Date(parsed.startTime);
    if (Number.isNaN(startDate.getTime())) {
      throw new AppError('Invalid start time.', 400, 'INVALID_START_TIME');
    }
    const startMs = startDate.getTime();
    const endMs = startMs + parsed.durationMinutes * 60_000;
    const endIso = new Date(endMs).toISOString();

    // Check scheduling conflicts against teacher's existing events
    if (!parsed.allowConflict) {
      const existingSnap = await db
        .collection('calendarEvents')
        .where('teacherUid', '==', uid)
        .limit(500)
        .get();
      const existingEvents = existingSnap.docs.map((d) => d.data() as CalendarEventRecord);
      const conflict = findConflict(existingEvents, startMs, endMs);
      if (conflict) {
        res.status(409).json({
          error: `Scheduling conflict with "${conflict.title}" (${new Date(conflict.startTime).toLocaleString()}).`,
          code: 'SCHEDULE_CONFLICT',
          conflict,
        });
        return;
      }
    }

    let courseTitle: string | undefined;
    let subject = parsed.subject?.trim() || undefined;
    if (parsed.courseId) {
      const cSnap = await db.collection('courses').doc(parsed.courseId).get();
      if (cSnap.exists && (cSnap.data() as CourseRecord).teacherUid === uid) {
        const course = cSnap.data() as CourseRecord;
        courseTitle = course.title;
        if (!subject) subject = course.subject;
      }
    }

    const now = new Date().toISOString();
    const id = `evt_${crypto.randomUUID()}`;
    const roomId = `cls-${crypto.randomBytes(4).toString('hex')}`;
    const meetingLink = parsed.meetingLink?.trim() || buildMeetingLink(roomId);

    const event: CalendarEventRecord = {
      id,
      teacherUid: uid,
      title: parsed.title.trim(),
      ...(parsed.description ? { description: parsed.description.trim() } : {}),
      ...(parsed.courseId ? { courseId: parsed.courseId } : {}),
      ...(courseTitle ? { courseTitle } : {}),
      ...(subject ? { subject } : {}),
      studentIds: Array.from(new Set(parsed.studentIds || [])),
      startTime: startDate.toISOString(),
      endTime: endIso,
      durationMinutes: parsed.durationMinutes,
      meetingLink,
      meetingRoomId: roomId,
      status: parsed.status || 'scheduled',
      reminderMinutes: parsed.reminderMinutes ?? 15,
      createdAt: now,
      updatedAt: now,
    };

    await db.collection('calendarEvents').doc(id).set(event);
    res.status(201).json({ event });
  } catch (err) {
    next(err);
  }
});

async function updateEventHandler(req: any, res: any, next: any) {
  try {
    const parsed = calendarEventUpdateSchema.parse(req.body);
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const id = String(req.params.id);

    const ref = db.collection('calendarEvents').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppError('Calendar event not found.', 404, 'EVENT_NOT_FOUND');
    }
    const existing = snap.data() as CalendarEventRecord;
    if (existing.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const nextStartIso = parsed.startTime
      ? new Date(parsed.startTime).toISOString()
      : existing.startTime;
    const nextDuration = parsed.durationMinutes ?? existing.durationMinutes;
    const startMs = new Date(nextStartIso).getTime();
    if (Number.isNaN(startMs)) {
      throw new AppError('Invalid start time.', 400, 'INVALID_START_TIME');
    }
    const endMs = startMs + nextDuration * 60_000;
    const nextEndIso = new Date(endMs).toISOString();

    const timesChanged =
      nextStartIso !== existing.startTime || nextDuration !== existing.durationMinutes;
    const nextStatus = parsed.status ?? existing.status;

    if (timesChanged && nextStatus !== 'cancelled' && !parsed.allowConflict) {
      const existingSnap = await db
        .collection('calendarEvents')
        .where('teacherUid', '==', uid)
        .limit(500)
        .get();
      const existingEvents = existingSnap.docs.map((d) => d.data() as CalendarEventRecord);
      const conflict = findConflict(existingEvents, startMs, endMs, id);
      if (conflict) {
        res.status(409).json({
          error: `Scheduling conflict with "${conflict.title}" (${new Date(conflict.startTime).toLocaleString()}).`,
          code: 'SCHEDULE_CONFLICT',
          conflict,
        });
        return;
      }
    }

    let courseTitle = existing.courseTitle;
    let subject = parsed.subject !== undefined ? parsed.subject.trim() || undefined : existing.subject;
    if (parsed.courseId !== undefined) {
      if (parsed.courseId) {
        const cSnap = await db.collection('courses').doc(parsed.courseId).get();
        if (cSnap.exists && (cSnap.data() as CourseRecord).teacherUid === uid) {
          const course = cSnap.data() as CourseRecord;
          courseTitle = course.title;
          if (!subject) subject = course.subject;
        }
      } else {
        courseTitle = undefined;
      }
    }

    const now = new Date().toISOString();
    const updated: CalendarEventRecord = {
      ...existing,
      ...(parsed.title !== undefined ? { title: parsed.title.trim() } : {}),
      ...(parsed.description !== undefined
        ? { description: parsed.description.trim() || undefined }
        : {}),
      ...(parsed.courseId !== undefined ? { courseId: parsed.courseId || undefined } : {}),
      courseTitle,
      subject,
      ...(parsed.studentIds !== undefined
        ? { studentIds: Array.from(new Set(parsed.studentIds)) }
        : {}),
      startTime: nextStartIso,
      endTime: nextEndIso,
      durationMinutes: nextDuration,
      ...(parsed.meetingLink !== undefined
        ? { meetingLink: parsed.meetingLink.trim() || existing.meetingLink }
        : {}),
      ...(parsed.reminderMinutes !== undefined
        ? { reminderMinutes: parsed.reminderMinutes }
        : {}),
      status: nextStatus,
      updatedAt: now,
    };

    const clean = Object.fromEntries(
      Object.entries(updated).filter(([, v]) => v !== undefined)
    );
    await ref.set(clean);
    res.json({ event: clean as CalendarEventRecord });
  } catch (err) {
    next(err);
  }
}

calendarRouter.put('/:id', updateEventHandler);
calendarRouter.patch('/:id', updateEventHandler);

calendarRouter.post('/:id/cancel', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const id = String(req.params.id);

    const ref = db.collection('calendarEvents').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppError('Calendar event not found.', 404, 'EVENT_NOT_FOUND');
    }
    const existing = snap.data() as CalendarEventRecord;
    if (existing.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const now = new Date().toISOString();
    await ref.update({ status: 'cancelled', updatedAt: now });
    res.json({ event: { ...existing, status: 'cancelled', updatedAt: now } });
  } catch (err) {
    next(err);
  }
});

calendarRouter.post('/:id/start', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const id = String(req.params.id);

    const ref = db.collection('calendarEvents').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppError('Calendar event not found.', 404, 'EVENT_NOT_FOUND');
    }
    const existing = snap.data() as CalendarEventRecord;
    if (existing.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const now = new Date().toISOString();
    await ref.update({ status: 'live', updatedAt: now });
    res.json({
      event: { ...existing, status: 'live', updatedAt: now },
      classroomPath: `/classroom?roomId=${encodeURIComponent(existing.meetingRoomId)}`,
      joinLink: existing.meetingLink,
    });
  } catch (err) {
    next(err);
  }
});

calendarRouter.delete('/:id', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const id = String(req.params.id);

    const ref = db.collection('calendarEvents').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppError('Calendar event not found.', 404, 'EVENT_NOT_FOUND');
    }
    const existing = snap.data() as CalendarEventRecord;
    if (existing.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    await ref.delete();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
