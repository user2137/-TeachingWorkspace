import { Router } from 'express';
import {
  AttendanceOverview,
  AttendanceOverviewSession,
  BackgroundJob,
  CodeProject,
  DashboardStats,
  DashboardSummary,
  GeneratedPdfRecord,
  GoogleIntegration,
  MeetingSession,
  RecentActivityItem,
  RecordingRecord,
  SharedDocument,
  StructuredLectureNotes,
  StudentRecord,
} from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { isFirebaseConfigured } from '../config/env';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import type { AttendanceSession } from './attendance';

export const dashboardRouter = Router();

function emptySummary(): DashboardSummary {
  return {
    googleIntegration: null,
    upcomingMeetings: [],
    activeMeetings: [],
    recentMeetings: [],
    todaysClasses: [],
    recentNotes: [],
    savedPdfs: [],
    recentCodeProjects: [],
    recentRecordings: [],
    sharedDocuments: [],
    recentJobs: [],
    stats: {
      totalStudents: 0,
      totalCourses: 0,
      todaysClassesCount: 0,
      upcomingClassesCount: 0,
      activeClassesCount: 0,
      completedLecturesCount: 0,
      totalLectureHours: 0,
      totalNotesCount: 0,
      totalPdfsCount: 0,
      totalRecordingsCount: 0,
      totalCodeProjectsCount: 0,
    },
    attendanceOverview: {
      totalSessions: 0,
      totalCheckIns: 0,
      uniqueStudentsAttended: 0,
      averageAttendancePerSession: 0,
      recentSessions: [],
    },
    recentActivity: [],
  };
}

function isSameLocalDay(dateIso: string, reference: Date): boolean {
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === reference.getFullYear() &&
    d.getMonth() === reference.getMonth() &&
    d.getDate() === reference.getDate()
  );
}

function toTimestamp(value?: string): number {
  if (!value) return 0;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

dashboardRouter.get('/summary', requireAuth, async (req, res, next) => {
  try {
    if (!isFirebaseConfigured()) {
      res.json(emptySummary());
      return;
    }

    const db = getFirestoreDb();
    const { uid } = req.user!;

    async function safeQuery<T>(fetchFn: () => Promise<T>, fallback: T): Promise<T> {
      try {
        return await fetchFn();
      } catch {
        return fallback;
      }
    }

    async function queryTeacherCollection<T extends Record<string, any>>(
      collectionName: string,
      sortField: string,
      limitCount: number
    ): Promise<T[]> {
      try {
        const snap = await db
          .collection(collectionName)
          .where('teacherUid', '==', uid)
          .orderBy(sortField, 'desc')
          .limit(limitCount)
          .get();
        return snap.docs.map((d) => d.data() as T);
      } catch {
        // Fallback when composite index is not yet deployed: query scoped to teacherUid and sort in memory.
        try {
          const snap = await db
            .collection(collectionName)
            .where('teacherUid', '==', uid)
            .limit(Math.max(limitCount, 50))
            .get();
          return snap.docs
            .map((d) => d.data() as T)
            .sort((a, b) => toTimestamp(b[sortField]) - toTimestamp(a[sortField]))
            .slice(0, limitCount);
        } catch {
          return [];
        }
      }
    }

    const [
      integrationSnap,
      meetings,
      notes,
      pdfs,
      codeProjects,
      sharedDocuments,
      recentJobs,
      recordings,
      attendanceSessions,
      students,
      coursesSnap,
    ] = await Promise.all([
      safeQuery(() => db.collection('googleIntegrations').doc(uid).get(), null),
      queryTeacherCollection<MeetingSession>('meetings', 'startTime', 100),
      queryTeacherCollection<StructuredLectureNotes>('lectureNotes', 'createdAt', 50),
      queryTeacherCollection<GeneratedPdfRecord>('generatedPdfs', 'createdAt', 50),
      queryTeacherCollection<CodeProject>('codeProjects', 'updatedAt', 25),
      queryTeacherCollection<SharedDocument>('sharedDocuments', 'createdAt', 20),
      queryTeacherCollection<BackgroundJob>('backgroundJobs', 'updatedAt', 15),
      queryTeacherCollection<RecordingRecord>('recordings', 'createdAt', 20),
      queryTeacherCollection<AttendanceSession>('attendanceSessions', 'startedAt', 50),
      queryTeacherCollection<StudentRecord>('students', 'createdAt', 200),
      safeQuery(
        () => db.collection('courses').where('teacherUid', '==', uid).limit(100).get(),
        null
      ),
    ]);

    const now = new Date();
    const nowMs = now.getTime();

    const activeMeetings = meetings.filter((m) => {
      if (m.status === 'ended' || m.status === 'cancelled') return false;
      const start = toTimestamp(m.startTime);
      const end = toTimestamp(m.endTime);
      return m.status === 'live' || (start <= nowMs && nowMs <= end);
    });

    const activeIds = new Set(activeMeetings.map((m) => m.id));

    const upcomingMeetings = meetings
      .filter(
        (m) =>
          !activeIds.has(m.id) &&
          m.status !== 'ended' &&
          m.status !== 'cancelled' &&
          toTimestamp(m.endTime) >= nowMs
      )
      .sort((a, b) => toTimestamp(a.startTime) - toTimestamp(b.startTime));

    const recentMeetings = meetings
      .filter((m) => m.status === 'ended' || toTimestamp(m.endTime) < nowMs)
      .sort((a, b) => toTimestamp(b.startTime) - toTimestamp(a.startTime));

    const todaysClasses = meetings
      .filter((m) => m.status !== 'cancelled' && isSameLocalDay(m.startTime, now))
      .sort((a, b) => toTimestamp(a.startTime) - toTimestamp(b.startTime));

    // Calculate total lecture hours from completed lectures and uploaded recordings
    const endedMeetingSeconds = recentMeetings.reduce((acc, m) => {
      if (m.recordingDurationSeconds && m.recordingDurationSeconds > 0) {
        return acc + m.recordingDurationSeconds;
      }
      const start = toTimestamp(m.startTime);
      const end = toTimestamp(m.endTime);
      if (start > 0 && end > start) {
        const diffSec = Math.round((end - start) / 1000);
        // Cap single class duration at 6 hours to avoid skewed calendar events
        return acc + Math.min(diffSec, 6 * 3600);
      }
      return acc;
    }, 0);

    const recordingOnlySeconds = recordings.reduce(
      (acc, r) => (r.durationSeconds > 0 ? acc + r.durationSeconds : acc),
      0
    );
    const totalSeconds = Math.max(endedMeetingSeconds, recordingOnlySeconds);
    const totalLectureHours = Math.round((totalSeconds / 3600) * 10) / 10;

    // Distinct courses/subjects from existing records (and `courses` collection once populated)
    const courseSet = new Set<string>();
    if (coursesSnap && coursesSnap.docs.length > 0) {
      for (const doc of coursesSnap.docs) {
        courseSet.add(`course:${doc.id}`);
      }
    }
    for (const m of meetings) {
      if (m.classroomCourseId) courseSet.add(`cc:${m.classroomCourseId}`);
      else if (m.subject?.trim()) courseSet.add(`sub:${m.subject.trim().toLowerCase()}`);
    }
    for (const n of notes) {
      if (n.lectureInfo?.subject?.trim()) {
        courseSet.add(`sub:${n.lectureInfo.subject.trim().toLowerCase()}`);
      }
    }
    for (const p of pdfs) {
      if (p.subject?.trim()) courseSet.add(`sub:${p.subject.trim().toLowerCase()}`);
    }

    // Attendance overview derived from real attendanceSessions records
    const uniqueStudentSet = new Set<string>();
    let totalCheckIns = 0;
    const recentAttendanceSessions: AttendanceOverviewSession[] = attendanceSessions
      .slice(0, 6)
      .map((s) => {
        const attendees = Object.values(s.attendees || {});
        const studentAttendees = attendees.filter((a) => a.role === 'student');
        return {
          id: s.id,
          roomId: s.roomId,
          title: s.title,
          subject: s.subject,
          startedAt: s.startedAt,
          attendeeCount: attendees.length,
          studentCount: studentAttendees.length,
        };
      });

    for (const s of attendanceSessions) {
      const attendees = Object.values(s.attendees || {});
      const studentAttendees = attendees.filter((a) => a.role === 'student');
      totalCheckIns += studentAttendees.length;
      for (const a of studentAttendees) {
        uniqueStudentSet.add((a.email || a.displayName || a.participantId).toLowerCase());
      }
    }

    const attendanceOverview: AttendanceOverview = {
      totalSessions: attendanceSessions.length,
      totalCheckIns,
      uniqueStudentsAttended: uniqueStudentSet.size,
      averageAttendancePerSession:
        attendanceSessions.length > 0
          ? Math.round((totalCheckIns / attendanceSessions.length) * 10) / 10
          : 0,
      recentSessions: recentAttendanceSessions,
    };

    const totalStudents = Math.max(students.length, uniqueStudentSet.size);

    const stats: DashboardStats = {
      totalStudents,
      totalCourses: courseSet.size,
      todaysClassesCount: todaysClasses.length,
      upcomingClassesCount: upcomingMeetings.length,
      activeClassesCount: activeMeetings.length,
      completedLecturesCount: recentMeetings.length,
      totalLectureHours,
      totalNotesCount: notes.length,
      totalPdfsCount: pdfs.length,
      totalRecordingsCount: recordings.length,
      totalCodeProjectsCount: codeProjects.length,
    };

    // Real chronological activity feed merged from persisted records
    const activityItems: RecentActivityItem[] = [];

    for (const m of meetings.slice(0, 5)) {
      activityItems.push({
        id: `meeting-${m.id}`,
        type: 'meeting',
        title: m.title,
        subtitle: m.subject ? `Class · ${m.subject}` : 'Live Classroom Session',
        timestamp: m.updatedAt || m.startTime,
        status: m.status,
        href: '/classroom',
      });
    }
    for (const n of notes.slice(0, 5)) {
      activityItems.push({
        id: `note-${n.id}`,
        type: 'note',
        title: n.lectureInfo.title,
        subtitle: `AI Notes · ${n.lectureInfo.subject}`,
        timestamp: n.updatedAt || n.createdAt,
        href: '/notes',
      });
    }
    for (const p of pdfs.slice(0, 4)) {
      activityItems.push({
        id: `pdf-${p.id}`,
        type: 'pdf',
        title: p.title,
        subtitle: `Resource PDF · ${p.subject || 'General'}`,
        timestamp: p.createdAt,
        href: '/pdfs',
      });
    }
    for (const r of recordings.slice(0, 4)) {
      activityItems.push({
        id: `rec-${r.id}`,
        type: 'recording',
        title: r.fileName,
        subtitle: `Recording · ${r.status}`,
        timestamp: r.updatedAt || r.createdAt,
        status: r.status,
        href: '/classroom',
      });
    }
    for (const c of codeProjects.slice(0, 4)) {
      activityItems.push({
        id: `code-${c.id}`,
        type: 'code',
        title: c.title,
        subtitle: `Code Studio · ${c.language}`,
        timestamp: c.updatedAt || c.createdAt,
        href: '/code-studio',
      });
    }
    for (const s of attendanceSessions.slice(0, 3)) {
      const count = Object.values(s.attendees || {}).filter((a) => a.role === 'student').length;
      activityItems.push({
        id: `att-${s.id}`,
        type: 'attendance',
        title: s.title,
        subtitle: `Attendance · ${count} student(s)`,
        timestamp: s.startedAt,
        href: '/attendance',
      });
    }
    for (const j of recentJobs.slice(0, 4)) {
      activityItems.push({
        id: `job-${j.id}`,
        type: 'job',
        title: j.type.replace(/_/g, ' '),
        subtitle: `Background task · ${j.status}`,
        timestamp: j.updatedAt || j.createdAt,
        status: j.status,
        href: '/notes',
      });
    }

    const recentActivity = activityItems
      .sort((a, b) => toTimestamp(b.timestamp) - toTimestamp(a.timestamp))
      .slice(0, 12);

    const googleIntegration =
      integrationSnap && integrationSnap.exists
        ? ({
            ...(integrationSnap as any).data(),
            encryptedRefreshToken: undefined,
          } as GoogleIntegration)
        : null;

    const payload: DashboardSummary = {
      googleIntegration,
      upcomingMeetings: upcomingMeetings.slice(0, 10),
      activeMeetings,
      recentMeetings: recentMeetings.slice(0, 10),
      todaysClasses,
      recentNotes: notes.slice(0, 10),
      savedPdfs: pdfs.slice(0, 10),
      recentCodeProjects: codeProjects.slice(0, 10),
      recentRecordings: recordings.slice(0, 8),
      sharedDocuments: sharedDocuments.slice(0, 10),
      recentJobs: recentJobs.slice(0, 10),
      stats,
      attendanceOverview,
      recentActivity,
    };

    res.json(payload);
  } catch (err) {
    const message =
      err instanceof Error && /index/i.test(err.message)
        ? 'Dashboard data is temporarily unavailable. Please try again shortly.'
        : 'Failed to load dashboard summary.';
    next(new AppError(message, 500, 'DASHBOARD_LOAD_FAILED'));
  }
});
