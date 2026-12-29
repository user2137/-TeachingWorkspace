# Google Cloud & Workspace Setup Guide

This platform preserves your existing Google Classroom & Google Meet workflow using official Google APIs.

## 1. Google Cloud Project & APIs
In [Google Cloud Console](https://console.cloud.google.com/), enable:
1. **Google Calendar API** (`calendar-json.googleapis.com`)
2. **Google Meet REST API** (`meet.googleapis.com`)
3. **Google Drive API** (`drive.googleapis.com`)
4. **Google Classroom API** (`classroom.googleapis.com`) — optional

## 2. OAuth 2.0 Consent Screen & Credentials
1. Configure OAuth Consent Screen (External or Internal for Google Workspace).
2. Add scopes:
   - `https://www.googleapis.com/auth/userinfo.email`
   - `https://www.googleapis.com/auth/userinfo.profile`
   - `https://www.googleapis.com/auth/calendar.readonly`
   - `https://www.googleapis.com/auth/meetings.space.readonly`
   - `https://www.googleapis.com/auth/drive.file`
   - (Optional) `https://www.googleapis.com/auth/classroom.courses.readonly`
3. Create an **OAuth 2.0 Web Application Client**:
   - Authorized Redirect URI: `http://localhost:4000/api/google/oauth/callback` (and your production backend URL `/api/google/oauth/callback`).
   - Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `backend/.env`.

## 3. Google Meet Transcripts & Recordings
- Google Meet transcription and recording require an eligible **Google Workspace** edition (e.g., Workspace for Education Plus, Teaching and Learning Upgrade, Business Standard/Plus, Enterprise) with host transcription/recording enabled.
- When a lecture ends, Google Meet generates a `conferenceRecord` with `transcripts` and/or `recordings` under `meet.conferenceRecords`.
- If a Meet transcript is unavailable but an authorized recording exists in Google Drive, the backend can fall back to Whisper by setting `WHISPER_API_KEY` in `backend/.env`.

## 4. Google Meet Add-ons SDK (Side Panel)
- Register `/meet-addon` as your Add-on Side Panel URL in the Google Workspace Marketplace SDK if you want teachers to open Code Studio, Whiteboard, and Notes directly inside Google Meet.
- Note: Standard external websites cannot embed the full Google Meet video call inside an `<iframe>`; launching Google Meet in its official tab/window alongside this workspace is the officially supported architecture.

## 5. Firebase & Re-enabling Login
- Currently `TEMP_BYPASS_AUTH=true` (backend) and `VITE_TEMP_BYPASS_AUTH=true` (frontend) are enabled for local UI preview.
- When ready to enforce real Google Sign-In:
  1. Fill `backend/.env` with Firebase Admin SDK credentials (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_STORAGE_BUCKET`).
  2. Fill `frontend/.env` with Firebase Web App credentials (`VITE_FIREBASE_*`).
  3. Set `TEMP_BYPASS_AUTH=false` and `VITE_TEMP_BYPASS_AUTH=false`.
  4. Deploy `firestore.rules`, `firestore.indexes.json`, and `storage.rules` via `firebase deploy --only firestore,storage`.
