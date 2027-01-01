import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';

// In-memory Firestore fake for isolated route testing
const collections = new Map<string, Map<string, any>>();

function getCol(name: string) {
  if (!collections.has(name)) collections.set(name, new Map());
  return collections.get(name)!;
}

function makeDocSnapshot(id: string, data: any) {
  return {
    id,
    exists: data !== undefined,
    data: () => (data !== undefined ? structuredClone(data) : undefined),
  };
}

function makeDocRef(colName: string, id: string) {
  return {
    id,
    get: async () => makeDocSnapshot(id, getCol(colName).get(id)),
    set: async (data: any, opts?: { merge?: boolean }) => {
      const col = getCol(colName);
      if (opts?.merge && col.has(id)) {
        col.set(id, { ...col.get(id), ...structuredClone(data) });
      } else {
        col.set(id, structuredClone(data));
      }
    },
    update: async (patch: any) => {
      const col = getCol(colName);
      if (!col.has(id)) throw new Error('Document not found');
      col.set(id, { ...col.get(id), ...structuredClone(patch) });
    },
    delete: async () => {
      getCol(colName).delete(id);
    },
  };
}

function makeQuery(colName: string, filters: Array<[string, string, any]> = [], limitN?: number) {
  return {
    where: (field: string, op: string, val: any) =>
      makeQuery(colName, [...filters, [field, op, val]], limitN),
    orderBy: () => makeQuery(colName, filters, limitN),
    limit: (n: number) => makeQuery(colName, filters, n),
    get: async () => {
      const col = getCol(colName);
      let docs = Array.from(col.entries()).map(([id, data]) => makeDocSnapshot(id, data));
      for (const [field, op, val] of filters) {
        if (op === '==') {
          docs = docs.filter((d) => d.data()?.[field] === val);
        }
      }
      if (limitN !== undefined) docs = docs.slice(0, limitN);
      return { docs, empty: docs.length === 0 };
    },
  };
}

const mockDb = {
  collection: (name: string) => ({
    doc: (id: string) => makeDocRef(name, id),
    where: (field: string, op: string, val: any) => makeQuery(name, [[field, op, val]]),
  }),
  batch: () => {
    const ops: Array<() => Promise<void>> = [];
    return {
      set: (ref: any, data: any) => ops.push(() => ref.set(data)),
      update: (ref: any, patch: any) => ops.push(() => ref.update(patch)),
      delete: (ref: any) => ops.push(() => ref.delete()),
      commit: async () => {
        for (const op of ops) await op();
      },
    };
  },
};

let currentUser: { uid: string; email: string; name: string } | null = {
  uid: 'teacher-1',
  email: 'teacher1@test.local',
  name: 'Teacher One',
};

vi.mock('../config/firebase', () => ({
  getFirestoreDb: () => mockDb,
  getFirebaseAuth: () => ({}),
}));

vi.mock('../middleware/auth', () => ({
  requireAuth: (req: any, res: any, next: any) => {
    if (!currentUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    req.user = currentUser;
    next();
  },
  optionalAuth: (req: any, _res: any, next: any) => {
    if (currentUser) req.user = currentUser;
    next();
  },
}));

import { createApp } from '../app';

const app = createApp();

describe('Phase 2 API — Courses, Students & Calendar', () => {
  beforeEach(() => {
    collections.clear();
    currentUser = {
      uid: 'teacher-1',
      email: 'teacher1@test.local',
      name: 'Teacher One',
    };
  });

  it('rejects unauthenticated requests across Phase 2 routes', async () => {
    currentUser = null;
    await request(app).get('/api/courses').expect(401);
    await request(app).get('/api/students').expect(401);
    await request(app).get('/api/calendar').expect(401);
  });

  it('supports Course CRUD with teacher data isolation', async () => {
    const createRes = await request(app)
      .post('/api/courses')
      .send({
        title: 'Algorithms 101',
        subject: 'Computer Science',
        description: 'Core algorithms course',
        status: 'active',
      })
      .expect(201);

    const courseId = createRes.body.course.id;
    expect(createRes.body.course.teacherUid).toBe('teacher-1');

    // Update
    const updateRes = await request(app)
      .put(`/api/courses/${courseId}`)
      .send({ title: 'Algorithms & Complexity' })
      .expect(200);
    expect(updateRes.body.course.title).toBe('Algorithms & Complexity');

    // Teacher 2 cannot read or delete Teacher 1's course
    currentUser = { uid: 'teacher-2', email: 't2@test.local', name: 'Teacher Two' };
    await request(app).get(`/api/courses/${courseId}`).expect(403);
    await request(app).delete(`/api/courses/${courseId}`).expect(403);

    // Teacher 1 can delete
    currentUser = { uid: 'teacher-1', email: 'teacher1@test.local', name: 'Teacher One' };
    await request(app).delete(`/api/courses/${courseId}`).expect(200);
    await request(app).get(`/api/courses/${courseId}`).expect(404);
  });

  it('supports Student CRUD, duplicate email check, enrollment sync & invite link', async () => {
    const courseRes = await request(app)
      .post('/api/courses')
      .send({ title: 'Physics', subject: 'Science' })
      .expect(201);
    const courseId = courseRes.body.course.id;

    const stuRes = await request(app)
      .post('/api/students')
      .send({
        name: 'Aarav Patel',
        email: 'aarav@student.local',
        courseIds: [courseId],
      })
      .expect(201);
    const studentId = stuRes.body.student.id;
    expect(stuRes.body.student.studentCode).toMatch(/^STU-/);

    // Duplicate email rejected
    await request(app)
      .post('/api/students')
      .send({ name: 'Duplicate Aarav', email: 'aarav@student.local' })
      .expect(409);

    // Course reflects enrolled student
    const detailRes = await request(app).get(`/api/courses/${courseId}`).expect(200);
    expect(detailRes.body.course.studentIds).toContain(studentId);
    expect(detailRes.body.students.length).toBe(1);

    // Generate invite link
    const inviteRes = await request(app)
      .post(`/api/students/${studentId}/invite`)
      .expect(200);
    expect(inviteRes.body.inviteUrl).toContain('invite=');

    // Deleting student cleans up course enrollment
    await request(app).delete(`/api/students/${studentId}`).expect(200);
    const afterCourse = await request(app).get(`/api/courses/${courseId}`).expect(200);
    expect(afterCourse.body.course.studentIds).not.toContain(studentId);
  });

  it('supports Calendar scheduling, conflict detection, cancel, start & delete', async () => {
    const startIso = '2027-02-01T10:00:00.000Z';
    const first = await request(app)
      .post('/api/calendar')
      .send({
        title: 'Linear Algebra Lecture',
        startTime: startIso,
        durationMinutes: 60,
      })
      .expect(201);
    const eventId = first.body.event.id;
    expect(first.body.event.meetingLink).toContain('/join/');

    // Overlapping event triggers 409 conflict
    await request(app)
      .post('/api/calendar')
      .send({
        title: 'Overlapping Class',
        startTime: '2027-02-01T10:30:00.000Z',
        durationMinutes: 60,
      })
      .expect(409);

    // Start class transitions to live
    const startRes = await request(app).post(`/api/calendar/${eventId}/start`).expect(200);
    expect(startRes.body.event.status).toBe('live');

    // Cancel class
    const cancelRes = await request(app).post(`/api/calendar/${eventId}/cancel`).expect(200);
    expect(cancelRes.body.event.status).toBe('cancelled');

    // Cancelled event no longer causes conflict
    await request(app)
      .post('/api/calendar')
      .send({
        title: 'Replacement Class',
        startTime: '2027-02-01T10:30:00.000Z',
        durationMinutes: 60,
      })
      .expect(201);

    // Delete original event
    await request(app).delete(`/api/calendar/${eventId}`).expect(200);
  });
});
