import { Router } from 'express';
import {
  CodeProject,
  GeneratedPdfRecord,
  GoogleIntegration,
  MeetingSession,
  SharedDocument,
  StructuredLectureNotes,
} from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { isFirebaseConfigured } from '../config/env';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

export const dashboardRouter = Router();

dashboardRouter.get('/summary', requireAuth, async (req, res, next) => {
  try {
    if (!isFirebaseConfigured()) {
      res.json({
        googleIntegration: null,
        upcomingMeetings: [],
        activeMeetings: [],
        recentMeetings: [],
        recentNotes: [],
        savedPdfs: [],
        recentCodeProjects: [],
        sharedDocuments: [],
        recentJobs: [],
      });
      return;
    }

    const db = getFirestoreDb();
    const { uid } = req.user!;

    // Helper to safely fetch a collection query, returning empty on failure
    async function safeQuery<T>(
      fetchFn: () => Promise<T>,
      fallback: T
    ): Promise<T> {
      try {
        return await fetchFn();
      } catch {
        // Log server-side only; do not expose raw Firestore errors to client
        return fallback;
      }
    }

    const [
      integrationSnap,
      meetingsSnap,
      notesSnap,
      pdfsSnap,
      codeSnap,
      sharesSnap,
      jobsSnap,
    ] = await Promise.all([
      safeQuery(() => db.collection('googleIntegrations').doc(uid).get(), null),
      safeQuery(
        () =>
          db
            .collection('meetings')
            .where('teacherUid', '==', uid)
            .orderBy('startTime', 'desc')
            .limit(20)
            .get(),
        { empty: true, docs: [] } as any
      ),
      safeQuery(
        () =>
          db
            .collection('lectureNotes')
            .where('teacherUid', '==', uid)
            .orderBy('createdAt', 'desc')
            .limit(10)
            .get(),
        { empty: true, docs: [] } as any
      ),
      safeQuery(
        () =>
          db
            .collection('generatedPdfs')
            .where('teacherUid', '==', uid)
            .orderBy('createdAt', 'desc')
            .limit(10)
            .get(),
        { empty: true, docs: [] } as any
      ),
      safeQuery(
        () =>
          db
            .collection('codeProjects')
            .where('teacherUid', '==', uid)
            .orderBy('updatedAt', 'desc')
            .limit(10)
            .get(),
        { empty: true, docs: [] } as any
      ),
      safeQuery(
        () =>
          db
            .collection('sharedDocuments')
            .where('teacherUid', '==', uid)
            .orderBy('createdAt', 'desc')
            .limit(10)
            .get(),
        { empty: true, docs: [] } as any
      ),
      safeQuery(
        () =>
          db
            .collection('backgroundJobs')
            .where('teacherUid', '==', uid)
            .orderBy('updatedAt', 'desc')
            .limit(10)
            .get(),
        { empty: true, docs: [] } as any
      ),
    ]);

    const nowMs = Date.now();
    const meetings = (meetingsSnap as any)?.docs
      ? (meetingsSnap as any).docs.map((d: any) => d.data() as MeetingSession)
      : [];
    const upcomingMeetings = meetings.filter(
      (m: MeetingSession) => new Date(m.endTime).getTime() >= nowMs && m.status !== 'ended'
    );
    const activeMeetings = meetings.filter((m: MeetingSession) => {
      const start = new Date(m.startTime).getTime();
      const end = new Date(m.endTime).getTime();
      return m.status === 'live' || (start <= nowMs && nowMs <= end);
    });
    const recentMeetings = meetings.filter(
      (m: MeetingSession) => m.status === 'ended' || new Date(m.endTime).getTime() < nowMs
    );

    const googleIntegration = integrationSnap && integrationSnap.exists
      ? ({
          ...(integrationSnap as any).data(),
          encryptedRefreshToken: undefined,
        } as GoogleIntegration)
      : null;

    res.json({
      googleIntegration,
      upcomingMeetings,
      activeMeetings,
      recentMeetings,
      recentNotes: (notesSnap as any)?.docs
        ? (notesSnap as any).docs.map((d: any) => d.data() as StructuredLectureNotes)
        : [],
      savedPdfs: (pdfsSnap as any)?.docs
        ? (pdfsSnap as any).docs.map((d: any) => d.data() as GeneratedPdfRecord)
        : [],
      recentCodeProjects: (codeSnap as any)?.docs
        ? (codeSnap as any).docs.map((d: any) => d.data() as CodeProject)
        : [],
      sharedDocuments: (sharesSnap as any)?.docs
        ? (sharesSnap as any).docs.map((d: any) => d.data() as SharedDocument)
        : [],
      recentJobs: (jobsSnap as any)?.docs
        ? (jobsSnap as any).docs.map((d: any) => d.data())
        : [],
    });
  } catch (err) {
    // Clean error message — never expose raw Firestore errors or index URLs
    const message =
      err instanceof Error && /index/i.test(err.message)
        ? 'Dashboard data is temporarily unavailable. Please try again shortly.'
        : err instanceof Error
        ? 'Failed to load dashboard summary.'
        : 'Failed to load dashboard summary.';
    next(new AppError(message, 500, 'DASHBOARD_LOAD_FAILED'));
  }
});