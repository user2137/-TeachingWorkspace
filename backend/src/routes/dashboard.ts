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

    const [
      integrationSnap,
      meetingsSnap,
      notesSnap,
      pdfsSnap,
      codeSnap,
      sharesSnap,
      jobsSnap,
    ] = await Promise.all([
      db.collection('googleIntegrations').doc(uid).get(),
      db
        .collection('meetings')
        .where('teacherUid', '==', uid)
        .orderBy('startTime', 'desc')
        .limit(20)
        .get(),
      db
        .collection('lectureNotes')
        .where('teacherUid', '==', uid)
        .orderBy('createdAt', 'desc')
        .limit(10)
        .get(),
      db
        .collection('generatedPdfs')
        .where('teacherUid', '==', uid)
        .orderBy('createdAt', 'desc')
        .limit(10)
        .get(),
      db
        .collection('codeProjects')
        .where('teacherUid', '==', uid)
        .orderBy('updatedAt', 'desc')
        .limit(10)
        .get(),
      db
        .collection('sharedDocuments')
        .where('teacherUid', '==', uid)
        .orderBy('createdAt', 'desc')
        .limit(10)
        .get(),
      db
        .collection('backgroundJobs')
        .where('teacherUid', '==', uid)
        .orderBy('updatedAt', 'desc')
        .limit(10)
        .get(),
    ]);

    const nowMs = Date.now();
    const meetings = meetingsSnap.docs.map((d) => d.data() as MeetingSession);
    const upcomingMeetings = meetings.filter(
      (m) => new Date(m.endTime).getTime() >= nowMs && m.status !== 'ended'
    );
    const activeMeetings = meetings.filter((m) => {
      const start = new Date(m.startTime).getTime();
      const end = new Date(m.endTime).getTime();
      return m.status === 'live' || (start <= nowMs && nowMs <= end);
    });
    const recentMeetings = meetings.filter(
      (m) => m.status === 'ended' || new Date(m.endTime).getTime() < nowMs
    );

    const googleIntegration = integrationSnap.exists
      ? ({
          ...(integrationSnap.data() as GoogleIntegration),
          encryptedRefreshToken: undefined,
        } as GoogleIntegration)
      : null;

    res.json({
      googleIntegration,
      upcomingMeetings,
      activeMeetings,
      recentMeetings,
      recentNotes: notesSnap.docs.map((d) => d.data() as StructuredLectureNotes),
      savedPdfs: pdfsSnap.docs.map((d) => d.data() as GeneratedPdfRecord),
      recentCodeProjects: codeSnap.docs.map((d) => d.data() as CodeProject),
      sharedDocuments: sharesSnap.docs.map((d) => d.data() as SharedDocument),
      recentJobs: jobsSnap.docs.map((d) => d.data()),
    });
  } catch (err) {
    next(err);
  }
});
