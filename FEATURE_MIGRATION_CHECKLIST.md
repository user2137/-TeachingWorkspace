# TeachingWorkspace — Feature Migration Checklist (Phase 1 Audit)

## 1. Complete Feature Inventory

### Backend Routes (14)

| Route | File | Purpose | Vercel Compatible? | Migration Action |
|-------|------|---------|-------------------|-----------------|
| `/api/health` | `health.ts` | Service health check | ✅ Yes | None |
| `/api/auth` | `auth.ts` | User profile, token verification | ✅ Yes | None |
| `/api/google` | `google.ts` | Google OAuth, Calendar, Meet, Drive | ✅ Yes | None |
| `/api/meetings` | `meetings.ts` | Meeting CRUD, sync, artifacts | ✅ Yes | None |
| `/api/notes` | `notes.ts` | Transcript retrieval, notes generation | ✅ Yes | Move heavy processing to background jobs |
| `/api/pdfs` | `pdfs.ts` | PDF generation, upload, download | ⚠️ Partial | PDF generation may timeout on Vercel (10s); use background job |
| `/api/recordings` | `recordings.ts` | Audio recording lifecycle | ✅ Yes | Chunk uploads limited to 4.5MB on Vercel |
| `/api/code` | `code.ts` | Code execution via Judge0/Wandbox | ✅ Yes | Use Wandbox (cloud) on Vercel |
| `/api/dashboard` | `dashboard.ts` | Dashboard summary data | ✅ Yes | None |
| `/api/shares` | `shares.ts` | Shared document links | ✅ Yes | None |
| `/api/whiteboards` | `whiteboards.ts` | Whiteboard CRUD | ✅ Yes | None |
| `/api/zoom` | `zoom.ts` | Zoom meeting link management | ✅ Yes | None |

### Backend Services (24)

| Service | File | Purpose | Vercel Compatible? | Migration Action |
|---------|------|---------|-------------------|-----------------|
| `app.ts` | `app.ts` | Express app setup, middleware, routes | ✅ Yes | Remove WebSocket upgrade handling |
| `index.ts` | `index.ts` | HTTP server + WebSocket attachment | ❌ No | Replace with serverless entry point |
| `worker.ts` | `worker.ts` | Background job polling | ❌ No | Replace with Firebase Cloud Functions or external cron |
| `firebase.ts` | `firebase.ts` | Firebase Admin SDK init | ✅ Yes | None |
| `env.ts` | `env.ts` | Environment validation (Zod) | ✅ Yes | None |
| `auth.ts` | `auth.ts` | Firebase ID token verification | ✅ Yes | None |
| `transcriptService.ts` | `transcriptService.ts` | Google Meet transcript + Whisper fallback | ✅ Yes | None |
| `geminiNotesService.ts` | `geminiNotesService.ts` | Gemini AI notes generation | ✅ Yes | None |
| `pdfGeneratorService.ts` | `pdfGeneratorService.ts` | PDFKit PDF generation | ⚠️ Partial | Font loading, timeout risk |
| `pdfStorageService.ts` | `pdfStorageService.ts` | Firebase Storage + local fallback | ✅ Yes | Remove local fallback |
| `recordingService.ts` | `recordingService.ts` | Audio recording lifecycle | ✅ Yes | None |
| `googleMeetService.ts` | `googleMeetService.ts` | Google Meet artifact detection | ✅ Yes | None |
| `googleAuthService.ts` | `googleAuthService.ts` | Google OAuth token management | ✅ Yes | None |
| `jobRunnerService.ts` | `jobRunnerService.ts` | Background job processing | ❌ No | Replace with Firebase Cloud Functions scheduled trigger |
| `code.ts` (route) | `code.ts` | Code execution endpoints | ✅ Yes | Use Wandbox |
| `aiCodeAnalysisService.ts` | `aiCodeAnalysisService.ts` | Gemini code analysis | ✅ Yes | None |
| `cloudSandboxService.ts` | `cloudSandboxService.ts` | Wandbox API integration | ✅ Yes | None |
| `dockerExecutionProvider.ts` | `dockerExecutionProvider.ts` | Docker-based code execution | ❌ No | Disable on Vercel (use Wandbox) |
| `interactiveRunner.ts` | `interactiveRunner.ts` | Interactive code runner | ❌ No | Replace with browser-based execution |
| `localDevRunner.ts` | `localDevRunner.ts` | Local dev sandbox | ❌ No | Not needed in production |
| `judge0Service.ts` | `judge0Service.ts` | Judge0 API integration | ✅ Yes | Optional, self-hosted |
| `driveService.ts` | `driveService.ts` | Google Drive PDF upload | ✅ Yes | None |
| `wsTerminalGateway.ts` | `wsTerminalGateway.ts` | WebSocket terminal | ❌ No | Replace with Firebase Realtime DB or browser terminal |
| `wsClassroomGateway.ts` | `wsClassroomGateway.ts` | WebSocket classroom signaling | ❌ No | Replace with Firebase Realtime DB |
| `localStore.ts` | `localStore.ts` | Local file storage | ❌ No | Remove (use Firebase Storage) |

### Frontend Pages (10)

| Page | File | Purpose | Migration Action |
|------|------|---------|-----------------|
| Dashboard | `DashboardPage.tsx` | Teacher dashboard | None (already uses API) |
| Live Classroom | `LiveClassroomPage.tsx` | Google Meet + WebRTC | Replace WebSocket with Firebase RTDB |
| Meet Addon | `MeetAddonPage.tsx` | Google Meet addon view | None |
| Code Studio | `CodeStudioPage.tsx` | Code editor + execution | Upgrade to Monaco + Pyodide |
| AI Notes | `AiNotesPage.tsx` | Notes generation + PDF | None (already uses API) |
| PDFs | `PdfsPage.tsx` | PDF management | None (already uses API) |
| Whiteboard | `WhiteboardPage.tsx` | Drawing canvas | Replace WebSocket sync with Firebase RTDB |
| Settings | `SettingsPage.tsx` | Teacher settings | None |
| Shared Viewer | `SharedViewerPage.tsx` | Student shared content view | None |
| Login | `LoginPage.tsx` | Firebase Auth login | None |

### Frontend Components (17)

| Component | File | Purpose | Migration Action |
|-----------|------|---------|-----------------|
| Layout | `Layout.tsx` | Sidebar navigation | None |
| AI Code Analysis Panel | `AiCodeAnalysisPanel.tsx` | Code analysis UI | None |
| AI Notes Panel | `AiNotesPanel.tsx` | Notes display | None |
| Auth Context | `AuthContext.tsx` | Firebase Auth state | None |
| Code Editor | `CodeEditor.tsx` | Code editing | Upgrade to Monaco |
| Google Meet View | `GoogleMeetView.tsx` | Meet iframe | None |
| Live Classroom | `LiveClassroom.tsx` | Classroom UI | Replace WebSocket with Firebase RTDB |
| Meeting Selector | `MeetingSelector.tsx` | Meeting picker | None |
| Monaco Editor | `MonacoEditor.tsx` | Monaco wrapper | Already exists |
| PDF Viewer | `PdfViewer.tsx` | PDF display | None |
| Student Sharing | `StudentSharing.tsx` | Share links | None |
| Terminal | `Terminal.tsx` | xterm terminal | Replace with browser virtual terminal |
| Whiteboard | `Whiteboard.tsx` | Canvas drawing | Replace WebSocket sync with Firebase RTDB |
| Whiteboard Toolbar | `WhiteboardToolbar.tsx` | Drawing tools | None |
| Whiteboard Canvas | `WhiteboardCanvas.tsx` | Canvas rendering | None |

### Firebase Collections (14)

| Collection | Purpose | Vercel Compatible? |
|------------|---------|-------------------|
| `users` | User profiles | ✅ |
| `teacherProfiles` | Teacher settings | ✅ |
| `googleIntegrations` | Google OAuth tokens | ✅ |
| `meetings` | Meeting sessions | ✅ |
| `meetingArtifacts` | Google Meet artifacts | ✅ |
| `transcripts` | Lecture transcripts | ✅ |
| `lectureNotes` | AI-generated notes | ✅ |
| `generatedPdfs` | PDF records | ✅ |
| `codeProjects` | Code Studio projects | ✅ |
| `whiteboards` | Whiteboard data | ✅ |
| `backgroundJobs` | Job queue | ✅ |
| `sharedDocuments` | Shared links | ✅ |
| `students` | Student records | ✅ |
| `lectureRecordings` | Recording metadata | ✅ |

### WebSocket Endpoints (2)

| Endpoint | File | Purpose | Migration Target |
|----------|------|---------|-----------------|
| `/ws/terminal` | `wsTerminalGateway.ts` | Interactive terminal | Firebase Realtime DB or browser-only terminal |
| `/ws/classroom` | `wsClassroomGateway.ts` | Classroom signaling + whiteboard sync | Firebase Realtime DB |

---

## 2. Feature Migration Checklist

### Phase 1: Audit ✅ COMPLETE
- [x] Inspect complete repository
- [x] Read CLOUD_MIGRATION_AUDIT.md
- [x] Identify Render-dependent APIs
- [x] Identify WebSocket connections
- [x] Identify Docker execution dependencies
- [x] Identify background workers
- [x] Identify local filesystem dependencies
- [x] Identify Code Studio features
- [x] Identify classroom, whiteboard, AI Notes, PDF functionality
- [x] Identify Firebase collections, rules, auth flows

### Phase 2: Code Studio Upgrade
- [ ] 2.1 Professional Code Editor (Monaco)
  - [ ] Syntax highlighting (already have MonacoEditor)
  - [ ] IntelliSense where supported
  - [ ] Auto indentation
  - [ ] Code formatting
  - [ ] Line numbers (Monaco default)
  - [ ] Bracket matching (Monaco default)
  - [ ] Code folding (Monaco default)
  - [ ] Find and replace (Monaco default)
  - [ ] Multiple tabs
  - [ ] Multiple files
  - [ ] File explorer
  - [ ] Keyboard shortcuts
  - [ ] Light/dark themes
  - [ ] Font-size controls
  - [ ] Word wrap
  - [ ] Minimap
  - [ ] Error highlighting
- [ ] 2.2 Multi-Language Support
  - [ ] HTML: Live browser preview
  - [ ] CSS: Live styling preview
  - [ ] JavaScript: Browser execution + console
  - [ ] Python: Pyodide integration
  - [ ] JSON: Validation + formatting
  - [ ] TypeScript: Editing + diagnostics
- [ ] 2.3 Live Preview Panel
  - [ ] Run/Stop/Refresh buttons
  - [ ] Desktop/Tablet/Mobile preview
  - [ ] Fullscreen preview
  - [ ] Separate console
  - [ ] Runtime error display
  - [ ] Sandboxed iframe
- [ ] 2.4 Browser-Based Virtual Terminal
  - [ ] help, clear, echo, pwd, ls, mkdir, touch, cat, date, whoami
  - [ ] Virtual project filesystem
  - [ ] File creation/reading/editing/deletion
  - [ ] Python execution via Pyodide
  - [ ] Clear "simulated terminal" disclaimer
- [ ] 2.5 Project Management
  - [ ] New/Open/Save/Rename/Delete project
  - [ ] Create folders/files
  - [ ] Import/Export (ZIP)
  - [ ] Autosave + save status
  - [ ] Firestore for metadata + source
- [ ] 2.6 AI Coding Assistant
  - [ ] Explain code
  - [ ] Find bugs
  - [ ] Suggest fixes
  - [ ] Generate code
  - [ ] Improve code
  - [ ] Add comments
  - [ ] Explain errors
  - [ ] Generate examples
  - [ ] Secure Gemini API (server-side only)
- [ ] 2.7 Classroom Integration
  - [ ] Share selected code with students
  - [ ] Demonstrate code during Live Classroom
  - [ ] Share project files
  - [ ] Student view-only by default
  - [ ] Teacher-controlled editing permission
  - [ ] Revoke shared access
  - [ ] Preserve private teacher projects

### Phase 3: Backend Migration
- [ ] Move compatible APIs to Vercel Functions
- [ ] Maintain API contracts
- [ ] Validate Firebase ID tokens
- [ ] Maintain teacherUid authorization
- [ ] Protect private teacher data
- [ ] Keep secrets in server-side env vars
- [ ] Add error handling
- [ ] Avoid long-running requests
- [ ] Avoid persistent connections in Vercel Functions

### Phase 4: Real-Time Classroom
- [ ] Classroom creation
- [ ] Joining via shared links
- [ ] Teacher/student role verification
- [ ] Real-time classroom state (Firebase RTDB)
- [ ] Real-time chat
- [ ] Student online/offline presence
- [ ] Whiteboard synchronization (Firebase RTDB)
- [ ] Shared notes
- [ ] Shared code
- [ ] Classroom access revocation
- [ ] Reconnect handling
- [ ] Conflict-safe synchronization

### Phase 5: Whiteboard
- [ ] Drawing
- [ ] Eraser
- [ ] Text tool
- [ ] Shapes
- [ ] Colors
- [ ] Undo/redo
- [ ] Grid
- [ ] Fullscreen
- [ ] Clear canvas
- [ ] Multiple participants
- [ ] Real-time sync (Firebase RTDB)
- [ ] Teacher-controlled student editing
- [ ] Batch Firebase writes (avoid excessive writes)

### Phase 6: AI Notes and PDF
- [ ] AI note generation (already works)
- [ ] Note editing
- [ ] Autosave
- [ ] Classroom sharing
- [ ] Private notes
- [ ] PDF export (browser-based)
- [ ] Download
- [ ] Print layout
- [ ] Browser-based PDF generation (jsPDF or similar)
- [ ] Fonts available without Render filesystem

### Phase 7: File Management
- [ ] Audit current upload/download
- [ ] Evaluate storage options (Firebase Storage Spark plan)
- [ ] Verify Firebase Storage billing eligibility
- [ ] Do not store large binaries in Firestore
- [ ] Document limitations if no no-card solution

### Phase 8: Security
- [ ] Teacher complete workspace access
- [ ] Students only access shared classroom resources
- [ ] Validate auth on every protected API
- [ ] Firebase Security Rules
- [ ] Validate shareId and visibility
- [ ] Prevent unauthorized project access
- [ ] Prevent unauthorized file access
- [ ] Protect AI API credentials
- [ ] Isolate untrusted code execution
- [ ] Do not trust frontend role info alone

### Phase 9: Deployment
- [ ] Deploy frontend to Vercel
- [ ] Deploy compatible backend APIs as Vercel Functions
- [ ] Configure Firebase services
- [ ] Verify environment variables
- [ ] Verify Google OAuth
- [ ] Verify production domain auth
- [ ] Do not remove Render config until replacements tested
- [ ] No card-required hosting dependency

### Phase 10: Complete Testing
- [ ] Code Studio: HTML, CSS, JS, Python, editor, save/restore, terminal, ZIP, AI
- [ ] Classroom: create, join, chat, presence, whiteboard sync, shared code, permissions, reconnect
- [ ] AI Notes: generation, editing, sharing, PDF export
- [ ] PDF: export, download, print
- [ ] Authentication: login, token verification, role enforcement
- [ ] File management: upload, download, storage
- [ ] Security rules: teacher/student isolation
- [ ] Mobile responsiveness
- [ ] Production build
- [ ] Lint
- [ ] Automated tests
- [ ] Browser tests
- [ ] API tests
- [ ] Firebase permission tests

---

## 3. Migration Priority Matrix

### Must Migrate (Blocking Vercel Deployment)
1. **WebSocket → Firebase Realtime DB**: Classroom signaling + whiteboard sync
2. **Background jobs → Firebase Cloud Functions**: Job runner polling
3. **Docker execution → Wandbox only**: Set `EXECUTION_PROVIDER=local`, `ALLOW_CLOUD_SANDBOX_FALLBACK=true`

### Should Migrate (Improves Vercel Compatibility)
4. **PDF generation → Browser-based**: Use jsPDF or html2pdf.js to avoid server timeout
5. **File uploads → Direct to Firebase Storage**: Bypass 4.5MB Vercel body limit
6. **Terminal → Browser virtual terminal**: No WebSocket needed

### Nice to Have (Future Enhancement)
7. **Code Studio Monaco upgrade**: Already have MonacoEditor component
8. **Pyodide Python execution**: Browser-based Python
9. **AI Coding Assistant**: Reuse existing Gemini integration

---

## 4. Existing Firebase Collections (14)

All collections already exist and are compatible with Vercel serverless. No changes needed.

| Collection | Purpose | Owner Filter |
|------------|---------|-------------|
| `users` | User profiles | `uid` |
| `teacherProfiles` | Teacher settings | `uid` |
| `googleIntegrations` | Google OAuth tokens | `uid` |
| `meetings` | Meeting sessions | `teacherUid` |
| `meetingArtifacts` | Google Meet artifacts | `teacherUid` |
| `transcripts` | Lecture transcripts | `teacherUid` |
| `lectureNotes` | AI-generated notes | `teacherUid` |
| `generatedPdfs` | PDF records | `teacherUid` |
| `codeProjects` | Code Studio projects | `teacherUid` |
| `whiteboards` | Whiteboard data | `teacherUid` |
| `backgroundJobs` | Job queue | `teacherUid` |
| `sharedDocuments` | Shared links | `teacherUid` |
| `students` | Student records | `teacherUid` |
| `lectureRecordings` | Recording metadata | `teacherUid` |

---

## 5. Existing Authentication Flow

1. Frontend: Firebase Auth (Google sign-in)
2. Backend: `requireAuth` middleware verifies Firebase ID token
3. Role: `UserRole = 'teacher' | 'student'` (defined in shared types)
4. Teacher: Full workspace access (all routes protected by `requireAuth`)
5. Student: Access via `SharedDocument` with `shareId` and `visibility` controls
6. Google OAuth: Separate flow for Google Workspace integration (Calendar, Meet, Drive)

**No changes needed** — existing auth model matches the single-teacher architecture.

---

## 6. Existing Code Studio Features

### Current Implementation (`CodeStudioPage.tsx`)
- Monaco Editor integration (already using `@monaco-editor/react`)
- Multi-file support
- Language selection (C, C++, Python, Java, JS, TS, Go, Rust, HTML, CSS)
- Code execution via Judge0/Wandbox/Cloud sandbox
- AI code analysis (Gemini)
- Project save/load (Firestore)
- Terminal (xterm.js)
- File explorer

### Migration Actions
- **Keep**: Monaco Editor, multi-file, project management
- **Upgrade**: Add Pyodide for browser Python execution
- **Replace**: Terminal WebSocket → browser virtual terminal
- **Replace**: Docker execution → Wandbox only
- **Add**: HTML/CSS live preview (already partially implemented)
- **Add**: Virtual file system for terminal
- **Add**: ZIP export/import

---

## 7. Existing Classroom Features

### Current Implementation (`LiveClassroomPage.tsx`)
- Google Meet integration via Electron WebContentsView (desktop only)
- WebRTC peer-to-peer classroom (alternative)
- Google Calendar sync
- Google Meet transcript retrieval
- AI notes generation from transcripts
- Whiteboard integration
- Code Studio integration
- Chat

### Migration Actions
- **Keep**: Google Meet integration (browser iframe)
- **Replace**: WebSocket signaling → Firebase Realtime DB
- **Keep**: Google Calendar sync
- **Keep**: AI notes generation
- **Add**: Student classroom view (restricted)
- **Add**: Shared code viewing for students

---

## 8. Existing Whiteboard Features

### Current Implementation (`WhiteboardPage.tsx`)
- Dual canvas system (background grid + foreground drawing)
- Pen, eraser, text, shapes, colors
- Undo/redo, grid, fullscreen, clear
- Multi-participant sync (WebSocket)
- Save/load from Firestore

### Migration Actions
- **Keep**: All drawing tools
- **Replace**: WebSocket sync → Firebase Realtime DB
- **Add**: Batch Firebase writes (avoid excessive writes)
- **Add**: Teacher-controlled student editing permissions

---

## 9. Existing AI Notes Features

### Current Implementation (`AiNotesPage.tsx`, `geminiNotesService.ts`)
- Transcript retrieval (Google Meet + Whisper fallback)
- Gemini AI notes generation (13 sections)
- PDF generation (PDFKit)
- Notes storage (Firestore)
- Background job processing
- Multi-language (English/Hindi)

### Migration Actions
- **Keep**: All AI notes functionality
- **Keep**: Gemini integration
- **Keep**: PDF generation (with font fallback)
- **Add**: Browser-based PDF generation option (jsPDF)
- **Add**: Recording consent UI

---

## 10. Existing PDF Features

### Current Implementation (`pdfGeneratorService.ts`, `PdfsPage.tsx`)
- PDFKit-based generation
- Cover page, TOC, code blocks, formulas
- Firebase Storage upload
- Download/view endpoints
- Google Drive upload
- Manual PDF upload

### Migration Actions
- **Keep**: All PDF functionality
- **Add**: Browser-based PDF generation (avoid server timeout)
- **Keep**: Firebase Storage for persistence
- **Keep**: Google Drive upload

---

## Conclusion

The TeachingWorkspace is a well-structured application with clear separation of concerns. The migration to Vercel + Firebase requires:

1. **Replacing WebSocket signaling** with Firebase Realtime Database (biggest change)
2. **Replacing background jobs** with Firebase Cloud Functions or external scheduler
3. **Disabling Docker execution** in favor of Wandbox cloud sandbox
4. **Upgrading Code Studio** with Monaco + Pyodide + browser terminal
5. **Adding browser-based PDF generation** as an alternative to server-side PDFKit

All existing functionality can be preserved. The migration is feasible within the ₹0/month constraint using free tiers of Vercel, Firebase, and external services.

**No code changes have been made in this phase. The audit and migration plan are complete.**

Proceed to Phase 2 (Code Studio Upgrade) when ready.

---

## Phase 2B: Code Studio Execution Integration (Completed)

### Language Support Matrix

| Language | Execution Method | Status | Notes |
|----------|-----------------|--------|-------|
| Python | Pyodide (WebAssembly) | Verified | Browser-native, no server required |
| TypeScript | tsc transpile + iframe | Verified | Browser-native transpilation |
| JavaScript | iframe preview | Verified | Browser-native execution |
| HTML/CSS | Live preview iframe | Verified | Browser-native rendering |
| JSON | JSON.parse validation | Verified | Browser-native validation |
| XML | DOMParser validation | Verified | Browser-native validation |
| Markdown | Preview rendering | Verified | Browser-native rendering |
| C, C++, Java, Go, Rust | Wandbox cloud sandbox | Requires backend | Cloud sandbox, no Docker on Vercel |

### VirtualTerminal Integration

- Shared VFS via getVfs() from lib/vfs/virtualFs.ts
- Terminal commands operate on shared virtual filesystem
- Tab completion uses VFS file listing

### Firestore Indexes

- All 8 composite indexes deployed successfully via firebase deploy --only firestore:indexes
- Includes backgroundJobs (teacherUid ASC, updatedAt DESC, __name__ ASC)

### Build and Lint Status

- Frontend build: PASS
- Frontend lint: PASS
- Backend build: PASS
- Backend lint: PASS
- Shared build: PASS
- Shared lint: PASS



---

## Phase 2C: Code Studio Cloud Persistence and Project Management (Completed)

### Features Implemented

- Debounced autosave (2s after changes)
- Project create, rename, delete, duplicate
- ZIP export/import with path safety and size limits
- Project list with search and recent projects
- File management (create, rename, delete files)
- Firestore ownership via teacherUid

### Build and Lint Status

- Frontend build: PASS
- Frontend lint: PASS
- Backend build: PASS
- Backend lint: PASS
- Shared build: PASS
- Shared lint: PASS



---

## Phase 2D: AI Coding Assistant (Completed)

### Features Implemented

- AI Assistant chat panel with conversation history
- Backend /code/ai-chat endpoint using Gemini
- Context-aware: language, code, execution errors
- Clear conversation, loading indicators, error handling
- Integrated as 'AI Assistant' tab in Code Studio

### Build and Lint Status

- Frontend build: PASS
- Frontend lint: PASS
- Backend build: PASS
- Backend lint: PASS
- Shared build: PASS
- Shared lint: PASS



---

## Phase 2E: Live Classroom Real-Time Migration (Foundational)

### Completed

- Added getRealtimeDb() to backend Firebase config
- Created database.rules.json with classroom presence/chat/signaling/whiteboard rules
- Updated firebase.json to include database rules
- RTDB instance needs to be created in Firebase Console before rules can be deployed

### Pending (requires RTDB instance creation)

- Full WebSocket-to-RTDB migration of classroom signaling
- Real-time chat and presence via RTDB
- Whiteboard synchronization via RTDB
- WebRTC signaling via RTDB
- Multi-user classroom testing

### Build and Lint Status

- Frontend build: PASS
- Frontend lint: PASS
- Backend build: PASS
- Backend lint: PASS
- Shared build: PASS
- Shared lint: PASS



---

## Phase 2E: RTDB Configuration Complete

### Completed

- RTDB security rules deployed to ai-teaching-ws-2026-default-rtdb
- Frontend Firebase SDK configured with RTDB URL
- Backend getRealtimeDb() configured with RTDB URL
- Created frontend/src/lib/rtdb.ts helper
- Avoided duplicate Firebase initialization

### Build and Lint Status

- Frontend build: PASS
- Frontend lint: PASS
- Backend build: PASS
- Backend lint: PASS
- Shared build: PASS
- Shared lint: PASS



---

## Phase 2F: Live Classroom RTDB Migration (Foundational)

### Implemented

- Created useClassroomRtdb hook with presence, chat, signaling, whiteboard
- RTDB onDisconnect cleanup for presence
- Security rules deployed
- Build and lint pass

### Pending

- Integration into LiveClassroomPage.tsx
- Multi-user testing
- WebSocket gateway removal (after verification)

### Build and Lint Status

- Frontend build: PASS
- Frontend lint: PASS
- Backend build: PASS
- Backend lint: PASS
- Shared build: PASS
- Shared lint: PASS



---

## Phase 2F: RTDB Integration into LiveClassroomPage (Completed)

### Implemented

- useClassroomRtdb hook integrated into LiveClassroomPage
- RTDB chat messages synced to local chatMessages state
- handleSendChat now sends via RTDB (parallel to WebSocket)
- Presence available via rtdb.peers
- WebRTC signaling available via rtdb.sendSignal/listenForSignals
- Whiteboard sync available via rtdb.sendWhiteboardEvent/listenForWhiteboard

### Build and Lint Status

- Frontend build: PASS
- Frontend lint: PASS
- Backend build: PASS
- Backend lint: PASS
- Shared build: PASS
- Shared lint: PASS

### Remaining

- Full WebRTC signaling migration via RTDB (peer connection logic)
- Multi-user testing
- WebSocket gateway removal (after verification)



---

## Phase 2F: WebRTC Signaling Migration to RTDB (Completed)

### Implemented

- WebRTC offer/answer/ICE exchange migrated to RTDB signaling
- onicecandidate now uses rtdb.sendSignal
- Offer creation uses rtdb.sendSignal
- RTDB signaling listener connected to RTCPeerConnection logic
- Chat duplication fixed: RTDB primary, WebSocket fallback only
- createPeerConnectionRef ref for cross-effect access
- Build and lint pass

### Remaining

- Multi-user manual testing (chat, presence, whiteboard, WebRTC)
- Whiteboard event wiring to RTDB (listen/send)
- WebSocket gateway removal (after verification)

### Build and Lint Status

- Frontend build: PASS
- Frontend lint: PASS
- Backend build: PASS
- Backend lint: PASS
- Shared build: PASS
- Shared lint: PASS



---

## Phase 2F: Whiteboard RTDB Synchronization (Completed)

### Implemented

- WhiteboardPage reads room param from URL for RTDB sync
- RTDB whiteboardElements path syncs full elements array
- Debounced writes (300ms) to avoid excessive RTDB writes
- Remote update flag prevents echo loops
- LiveClassroomPage passes room param to whiteboard iframe
- RTDB security rules updated with whiteboardElements path
- Rules deployed successfully

### Build and Lint Status

- Frontend build: PASS
- Frontend lint: PASS
- Backend build: PASS
- Backend lint: PASS
- Shared build: PASS
- Shared lint: PASS

### Remaining (requires manual multi-user testing)

- Teacher-to-student drawing sync verification
- Multi-participant sync
- Clear/erase sync
- Refresh/reconnect behavior
- WebSocket gateway removal (only after full verification)



---

## Architecture Clarification: Guest-Join Classroom

### Important

Students do NOT log into the main TeachingWorkspace. Only the teacher logs in.

Students join Live Classroom via invitation links as guests (Chrome Incognito, no workspace login).

### Security Implications

- RTDB rules require auth != null for classroom data access
- Guest users must authenticate (anonymous or token-based) to access RTDB
- Invitation tokens must be validated before granting classroom access
- Teacher workspace routes must not be accessible to guests
- Private project data must not be exposed to guests
- RTDB rules must NOT allow unrestricted unauthenticated access

### Google Meet Integration

Preserved unchanged. Not replaced or modified.

