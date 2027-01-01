import { Router } from 'express';
import crypto from 'crypto';
import {
  AssignmentRecord,
  CourseRecord,
  PaginatedResponse,
  studentCreateSchema,
  studentEnrollSchema,
  StudentRecord,
  studentUpdateSchema,
} from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { env } from '../config/env';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import type { AttendanceSession } from './attendance';

export const studentsRouter = Router();

studentsRouter.use(requireAuth);

function parsePagination(query: Record<string, unknown>) {
  const page = Math.max(1, Number.parseInt(String(query.page ?? '1'), 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(String(query.pageSize ?? '25'), 10) || 25));
  return { page, pageSize };
}

function generateStudentCode(): string {
  return `STU-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

studentsRouter.get('/', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const search = String(req.query.search ?? '').trim().toLowerCase();
    const status = String(req.query.status ?? '').trim().toLowerCase();
    const courseId = String(req.query.courseId ?? '').trim();
    const sort = String(req.query.sort ?? 'name').trim().toLowerCase();
    const { page, pageSize } = parsePagination(req.query as Record<string, unknown>);

    const snap = await db
      .collection('students')
      .where('teacherUid', '==', uid)
      .limit(500)
      .get();

    let students = snap.docs.map((d) => d.data() as StudentRecord);

    if (search) {
      students = students.filter(
        (s) =>
          s.name.toLowerCase().includes(search) ||
          s.email.toLowerCase().includes(search) ||
          (s.studentCode || '').toLowerCase().includes(search) ||
          (s.phone || '').toLowerCase().includes(search)
      );
    }
    if (status && ['active', 'invited', 'inactive'].includes(status)) {
      students = students.filter((s) => (s.status || 'active') === status);
    }
    if (courseId && courseId !== 'all') {
      students = students.filter(
        (s) => (s.courseIds || []).includes(courseId) || s.classroomCourseId === courseId
      );
    }

    if (sort === 'newest') {
      students.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    } else if (sort === 'code') {
      students.sort((a, b) => (a.studentCode || '').localeCompare(b.studentCode || ''));
    } else {
      students.sort((a, b) => a.name.localeCompare(b.name));
    }

    const total = students.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const items = students.slice((safePage - 1) * pageSize, safePage * pageSize);

    const payload: PaginatedResponse<StudentRecord> = {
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

studentsRouter.get('/:id', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const id = String(req.params.id);

    const doc = await db.collection('students').doc(id).get();
    if (!doc.exists) {
      throw new AppError('Student not found.', 404, 'STUDENT_NOT_FOUND');
    }
    const student = doc.data() as StudentRecord;
    if (student.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const [coursesSnap, attSnap, assignSnap] = await Promise.all([
      db.collection('courses').where('teacherUid', '==', uid).limit(200).get(),
      db.collection('attendanceSessions').where('teacherUid', '==', uid).limit(200).get(),
      db.collection('assignments').where('teacherUid', '==', uid).limit(200).get(),
    ]);

    const enrolledSet = new Set(student.courseIds || []);
    const enrolledCourses = coursesSnap.docs
      .map((d) => d.data() as CourseRecord)
      .filter((c) => enrolledSet.has(c.id) || (c.studentIds || []).includes(student.id));

    // Match attendance records by email (case-insensitive) or displayName
    const studentEmail = student.email.toLowerCase();
    const studentName = student.name.toLowerCase();
    const attendanceHistory: Array<{
      sessionId: string;
      roomId: string;
      title: string;
      subject?: string;
      date: string;
      durationMinutes: number;
      status: string;
    }> = [];

    for (const d of attSnap.docs) {
      const session = d.data() as AttendanceSession;
      const attendees = Object.values(session.attendees || {});
      const match = attendees.find(
        (a) =>
          (a.email && a.email.toLowerCase() === studentEmail) ||
          a.displayName.toLowerCase() === studentName
      );
      if (match) {
        attendanceHistory.push({
          sessionId: session.id,
          roomId: session.roomId,
          title: session.title,
          subject: session.subject,
          date: session.startedAt,
          durationMinutes: match.durationMinutes,
          status: match.status,
        });
      }
    }
    attendanceHistory.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );

    const assignments = assignSnap.docs
      .map((d) => d.data() as AssignmentRecord)
      .filter(
        (a) => !a.classroomCourseId || enrolledSet.has(a.classroomCourseId)
      );

    res.json({
      student,
      enrolledCourses,
      attendanceHistory,
      assignments,
    });
  } catch (err) {
    next(err);
  }
});

studentsRouter.post('/', async (req, res, next) => {
  try {
    const parsed = studentCreateSchema.parse(req.body);
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const normalizedEmail = parsed.email.trim().toLowerCase();

    // Prevent duplicate email within the single teacher's roster
    const existingSnap = await db
      .collection('students')
      .where('teacherUid', '==', uid)
      .limit(500)
      .get();

    const duplicate = existingSnap.docs.find(
      (d) => (d.data() as StudentRecord).email.toLowerCase() === normalizedEmail
    );
    if (duplicate) {
      throw new AppError(
        'A student with this email already exists in your roster.',
        409,
        'DUPLICATE_STUDENT_EMAIL'
      );
    }

    const existingCodes = new Set(
      existingSnap.docs
        .map((d) => (d.data() as StudentRecord).studentCode)
        .filter(Boolean)
    );
    let studentCode = parsed.studentCode?.trim().toUpperCase() || generateStudentCode();
    if (parsed.studentCode && existingCodes.has(studentCode)) {
      throw new AppError(
        'This student ID is already assigned.',
        409,
        'DUPLICATE_STUDENT_CODE'
      );
    }
    while (existingCodes.has(studentCode)) {
      studentCode = generateStudentCode();
    }

    const now = new Date().toISOString();
    const id = `stu_${crypto.randomUUID()}`;
    const courseIds = Array.from(new Set(parsed.courseIds || []));

    const student: StudentRecord = {
      id,
      teacherUid: uid,
      studentCode,
      name: parsed.name.trim(),
      email: normalizedEmail,
      ...(parsed.phone ? { phone: parsed.phone.trim() } : {}),
      ...(parsed.photoURL ? { photoURL: parsed.photoURL } : {}),
      courseIds,
      status: parsed.status || 'active',
      ...(parsed.notes ? { notes: parsed.notes.trim() } : {}),
      createdAt: now,
      updatedAt: now,
    };

    const batch = db.batch();
    batch.set(db.collection('students').doc(id), student);

    for (const cid of courseIds) {
      const cRef = db.collection('courses').doc(cid);
      const cSnap = await cRef.get();
      if (cSnap.exists && (cSnap.data() as CourseRecord).teacherUid === uid) {
        const currentStudents = (cSnap.data() as CourseRecord).studentIds || [];
        if (!currentStudents.includes(id)) {
          batch.update(cRef, {
            studentIds: [...currentStudents, id],
            updatedAt: now,
          });
        }
      }
    }

    await batch.commit();
    res.status(201).json({ student });
  } catch (err) {
    next(err);
  }
});

async function updateStudentHandler(req: any, res: any, next: any) {
  try {
    const parsed = studentUpdateSchema.parse(req.body);
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const id = String(req.params.id);

    const ref = db.collection('students').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppError('Student not found.', 404, 'STUDENT_NOT_FOUND');
    }
    const existing = snap.data() as StudentRecord;
    if (existing.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const now = new Date().toISOString();
    const updated: StudentRecord = {
      ...existing,
      ...(parsed.name !== undefined ? { name: parsed.name.trim() } : {}),
      ...(parsed.email !== undefined ? { email: parsed.email.trim().toLowerCase() } : {}),
      ...(parsed.phone !== undefined ? { phone: parsed.phone.trim() || undefined } : {}),
      ...(parsed.studentCode !== undefined
        ? { studentCode: parsed.studentCode.trim().toUpperCase() || existing.studentCode }
        : {}),
      ...(parsed.photoURL !== undefined ? { photoURL: parsed.photoURL || undefined } : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      ...(parsed.notes !== undefined ? { notes: parsed.notes.trim() || undefined } : {}),
      ...(parsed.courseIds !== undefined
        ? { courseIds: Array.from(new Set(parsed.courseIds)) }
        : {}),
      updatedAt: now,
    };

    const clean = Object.fromEntries(
      Object.entries(updated).filter(([, v]) => v !== undefined)
    );
    await ref.set(clean);
    res.json({ student: clean as StudentRecord });
  } catch (err) {
    next(err);
  }
}

studentsRouter.put('/:id', updateStudentHandler);
studentsRouter.patch('/:id', updateStudentHandler);

studentsRouter.post('/:id/enroll', async (req, res, next) => {
  try {
    const parsed = studentEnrollSchema.parse(req.body);
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const id = String(req.params.id);

    const sRef = db.collection('students').doc(id);
    const sSnap = await sRef.get();
    if (!sSnap.exists) {
      throw new AppError('Student not found.', 404, 'STUDENT_NOT_FOUND');
    }
    const existing = sSnap.data() as StudentRecord;
    if (existing.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const coursesSnap = await db
      .collection('courses')
      .where('teacherUid', '==', uid)
      .limit(200)
      .get();
    const ownedCourses = new Map<string, CourseRecord>();
    coursesSnap.docs.forEach((d) => {
      const c = d.data() as CourseRecord;
      ownedCourses.set(c.id, c);
    });

    const nextCourseIds = Array.from(new Set(parsed.courseIds)).filter((cid) =>
      ownedCourses.has(cid)
    );
    const prevSet = new Set(existing.courseIds || []);
    const nextSet = new Set(nextCourseIds);
    const now = new Date().toISOString();

    const batch = db.batch();
    batch.update(sRef, { courseIds: nextCourseIds, updatedAt: now });

    for (const [cid, course] of ownedCourses.entries()) {
      const currentStudents = new Set(course.studentIds || []);
      if (nextSet.has(cid) && !currentStudents.has(id)) {
        currentStudents.add(id);
        batch.update(db.collection('courses').doc(cid), {
          studentIds: Array.from(currentStudents),
          updatedAt: now,
        });
      } else if (!nextSet.has(cid) && prevSet.has(cid) && currentStudents.has(id)) {
        currentStudents.delete(id);
        batch.update(db.collection('courses').doc(cid), {
          studentIds: Array.from(currentStudents),
          updatedAt: now,
        });
      }
    }

    await batch.commit();
    res.json({ student: { ...existing, courseIds: nextCourseIds, updatedAt: now } });
  } catch (err) {
    next(err);
  }
});

studentsRouter.post('/:id/invite', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const id = String(req.params.id);

    const sRef = db.collection('students').doc(id);
    const sSnap = await sRef.get();
    if (!sSnap.exists) {
      throw new AppError('Student not found.', 404, 'STUDENT_NOT_FOUND');
    }
    const existing = sSnap.data() as StudentRecord;
    if (existing.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const token = crypto.randomBytes(24).toString('base64url');
    const now = new Date().toISOString();
    await sRef.update({
      inviteToken: token,
      invitedAt: now,
      status: existing.status === 'inactive' ? 'invited' : existing.status || 'invited',
      updatedAt: now,
    });

    const frontendBase = env.FRONTEND_URL.split(',')[0].trim().replace(/\/+$/, '');
    const inviteUrl = `${frontendBase}/join/lobby?invite=${token}`;

    res.json({
      ok: true,
      inviteUrl,
      invitedAt: now,
    });
  } catch (err) {
    next(err);
  }
});

studentsRouter.delete('/:id', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const id = String(req.params.id);

    const sRef = db.collection('students').doc(id);
    const sSnap = await sRef.get();
    if (!sSnap.exists) {
      throw new AppError('Student not found.', 404, 'STUDENT_NOT_FOUND');
    }
    const existing = sSnap.data() as StudentRecord;
    if (existing.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const now = new Date().toISOString();
    const batch = db.batch();
    batch.delete(sRef);

    for (const cid of existing.courseIds || []) {
      const cRef = db.collection('courses').doc(cid);
      const cSnap = await cRef.get();
      if (cSnap.exists && (cSnap.data() as CourseRecord).teacherUid === uid) {
        const nextStudents = ((cSnap.data() as CourseRecord).studentIds || []).filter(
          (sid) => sid !== id
        );
        batch.update(cRef, { studentIds: nextStudents, updatedAt: now });
      }
    }

    await batch.commit();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
