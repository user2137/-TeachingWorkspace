import { Router } from 'express';
import crypto from 'crypto';
import {
  CourseRecord,
  courseCreateSchema,
  courseEnrollSchema,
  courseUpdateSchema,
  PaginatedResponse,
  StudentRecord,
} from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

export const coursesRouter = Router();

coursesRouter.use(requireAuth);

function parsePagination(query: Record<string, unknown>) {
  const page = Math.max(1, Number.parseInt(String(query.page ?? '1'), 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(String(query.pageSize ?? '20'), 10) || 20));
  return { page, pageSize };
}

coursesRouter.get('/', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const search = String(req.query.search ?? '').trim().toLowerCase();
    const status = String(req.query.status ?? '').trim().toLowerCase();
    const subject = String(req.query.subject ?? '').trim().toLowerCase();
    const sort = String(req.query.sort ?? 'newest').trim().toLowerCase();
    const { page, pageSize } = parsePagination(req.query as Record<string, unknown>);

    const snap = await db
      .collection('courses')
      .where('teacherUid', '==', uid)
      .limit(500)
      .get();

    let courses = snap.docs.map((d) => d.data() as CourseRecord);

    if (search) {
      courses = courses.filter(
        (c) =>
          c.title.toLowerCase().includes(search) ||
          c.subject.toLowerCase().includes(search) ||
          c.description.toLowerCase().includes(search)
      );
    }
    if (status && ['active', 'draft', 'completed'].includes(status)) {
      courses = courses.filter((c) => c.status === status);
    }
    if (subject && subject !== 'all') {
      courses = courses.filter((c) => c.subject.toLowerCase() === subject);
    }

    if (sort === 'title') {
      courses.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sort === 'startdate') {
      courses.sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
    } else if (sort === 'students') {
      courses.sort((a, b) => (b.studentIds?.length || 0) - (a.studentIds?.length || 0));
    } else {
      courses.sort(
        (a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime()
      );
    }

    const total = courses.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const items = courses.slice((safePage - 1) * pageSize, safePage * pageSize);

    const payload: PaginatedResponse<CourseRecord> = {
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

coursesRouter.get('/:id', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const id = String(req.params.id);

    const doc = await db.collection('courses').doc(id).get();
    if (!doc.exists) {
      throw new AppError('Course not found.', 404, 'COURSE_NOT_FOUND');
    }
    const course = doc.data() as CourseRecord;
    if (course.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    // Fetch enrolled students safely scoped to this teacher
    let students: StudentRecord[] = [];
    if (course.studentIds && course.studentIds.length > 0) {
      const stuSnap = await db
        .collection('students')
        .where('teacherUid', '==', uid)
        .limit(500)
        .get();
      const enrolledSet = new Set(course.studentIds);
      students = stuSnap.docs
        .map((d) => d.data() as StudentRecord)
        .filter((s) => enrolledSet.has(s.id));
    }

    res.json({ course, students });
  } catch (err) {
    next(err);
  }
});

coursesRouter.post('/', async (req, res, next) => {
  try {
    const parsed = courseCreateSchema.parse(req.body);
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const now = new Date().toISOString();
    const id = `course_${crypto.randomUUID()}`;

    const course: CourseRecord = {
      id,
      teacherUid: uid,
      title: parsed.title.trim(),
      subject: parsed.subject.trim(),
      description: parsed.description?.trim() || '',
      ...(parsed.thumbnailUrl ? { thumbnailUrl: parsed.thumbnailUrl } : {}),
      status: parsed.status,
      ...(parsed.startDate ? { startDate: parsed.startDate } : {}),
      ...(parsed.endDate ? { endDate: parsed.endDate } : {}),
      chapters: (parsed.chapters || []).map((ch, idx) => ({
        ...ch,
        order: ch.order ?? idx,
      })),
      studentIds: Array.from(new Set(parsed.studentIds || [])),
      resources: parsed.resources || [],
      createdAt: now,
      updatedAt: now,
    };

    await db.collection('courses').doc(id).set(course);

    // Sync courseId onto enrolled students if provided
    if (course.studentIds.length > 0) {
      const batch = db.batch();
      for (const sid of course.studentIds) {
        const sRef = db.collection('students').doc(sid);
        const sSnap = await sRef.get();
        if (sSnap.exists && (sSnap.data() as StudentRecord).teacherUid === uid) {
          const existing = (sSnap.data() as StudentRecord).courseIds || [];
          if (!existing.includes(id)) {
            batch.update(sRef, {
              courseIds: [...existing, id],
              updatedAt: now,
            });
          }
        }
      }
      await batch.commit();
    }

    res.status(201).json({ course });
  } catch (err) {
    next(err);
  }
});

async function updateCourseHandler(req: any, res: any, next: any) {
  try {
    const parsed = courseUpdateSchema.parse(req.body);
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const id = String(req.params.id);

    const ref = db.collection('courses').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppError('Course not found.', 404, 'COURSE_NOT_FOUND');
    }
    const existing = snap.data() as CourseRecord;
    if (existing.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const now = new Date().toISOString();
    const updated: CourseRecord = {
      ...existing,
      ...(parsed.title !== undefined ? { title: parsed.title.trim() } : {}),
      ...(parsed.subject !== undefined ? { subject: parsed.subject.trim() } : {}),
      ...(parsed.description !== undefined ? { description: parsed.description.trim() } : {}),
      ...(parsed.thumbnailUrl !== undefined
        ? { thumbnailUrl: parsed.thumbnailUrl || undefined }
        : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      ...(parsed.startDate !== undefined ? { startDate: parsed.startDate || undefined } : {}),
      ...(parsed.endDate !== undefined ? { endDate: parsed.endDate || undefined } : {}),
      ...(parsed.chapters !== undefined ? { chapters: parsed.chapters } : {}),
      ...(parsed.studentIds !== undefined
        ? { studentIds: Array.from(new Set(parsed.studentIds)) }
        : {}),
      ...(parsed.resources !== undefined ? { resources: parsed.resources } : {}),
      updatedAt: now,
    };

    // Remove undefined keys cleanly for Firestore
    const clean = Object.fromEntries(
      Object.entries(updated).filter(([, v]) => v !== undefined)
    );

    await ref.set(clean);
    res.json({ course: clean as CourseRecord });
  } catch (err) {
    next(err);
  }
}

coursesRouter.put('/:id', updateCourseHandler);
coursesRouter.patch('/:id', updateCourseHandler);

coursesRouter.post('/:id/students', async (req, res, next) => {
  try {
    const parsed = courseEnrollSchema.parse(req.body);
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const id = String(req.params.id);

    const ref = db.collection('courses').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppError('Course not found.', 404, 'COURSE_NOT_FOUND');
    }
    const existing = snap.data() as CourseRecord;
    if (existing.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const stuSnap = await db
      .collection('students')
      .where('teacherUid', '==', uid)
      .limit(500)
      .get();
    const ownedStudents = new Map<string, StudentRecord>();
    stuSnap.docs.forEach((d) => {
      const s = d.data() as StudentRecord;
      ownedStudents.set(s.id, s);
    });

    const nextIds = Array.from(new Set(parsed.studentIds)).filter((sid) =>
      ownedStudents.has(sid)
    );
    const prevSet = new Set(existing.studentIds || []);
    const nextSet = new Set(nextIds);
    const now = new Date().toISOString();

    const batch = db.batch();
    batch.update(ref, { studentIds: nextIds, updatedAt: now });

    for (const [sid, student] of ownedStudents.entries()) {
      const currentCourses = new Set(student.courseIds || []);
      if (nextSet.has(sid) && !currentCourses.has(id)) {
        currentCourses.add(id);
        batch.update(db.collection('students').doc(sid), {
          courseIds: Array.from(currentCourses),
          updatedAt: now,
        });
      } else if (!nextSet.has(sid) && prevSet.has(sid) && currentCourses.has(id)) {
        currentCourses.delete(id);
        batch.update(db.collection('students').doc(sid), {
          courseIds: Array.from(currentCourses),
          updatedAt: now,
        });
      }
    }

    await batch.commit();
    res.json({ course: { ...existing, studentIds: nextIds, updatedAt: now } });
  } catch (err) {
    next(err);
  }
});

coursesRouter.delete('/:id/students/:studentId', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const id = String(req.params.id);
    const studentId = String(req.params.studentId);

    const ref = db.collection('courses').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppError('Course not found.', 404, 'COURSE_NOT_FOUND');
    }
    const existing = snap.data() as CourseRecord;
    if (existing.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const now = new Date().toISOString();
    const nextIds = (existing.studentIds || []).filter((sid) => sid !== studentId);
    const batch = db.batch();
    batch.update(ref, { studentIds: nextIds, updatedAt: now });

    const sRef = db.collection('students').doc(studentId);
    const sSnap = await sRef.get();
    if (sSnap.exists && (sSnap.data() as StudentRecord).teacherUid === uid) {
      const nextCourses = ((sSnap.data() as StudentRecord).courseIds || []).filter(
        (cid) => cid !== id
      );
      batch.update(sRef, { courseIds: nextCourses, updatedAt: now });
    }

    await batch.commit();
    res.json({ ok: true, studentIds: nextIds });
  } catch (err) {
    next(err);
  }
});

coursesRouter.delete('/:id', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const id = String(req.params.id);

    const ref = db.collection('courses').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppError('Course not found.', 404, 'COURSE_NOT_FOUND');
    }
    const existing = snap.data() as CourseRecord;
    if (existing.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const now = new Date().toISOString();
    const batch = db.batch();
    batch.delete(ref);

    for (const sid of existing.studentIds || []) {
      const sRef = db.collection('students').doc(sid);
      const sSnap = await sRef.get();
      if (sSnap.exists && (sSnap.data() as StudentRecord).teacherUid === uid) {
        const nextCourses = ((sSnap.data() as StudentRecord).courseIds || []).filter(
          (cid) => cid !== id
        );
        batch.update(sRef, { courseIds: nextCourses, updatedAt: now });
      }
    }

    await batch.commit();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
