# TeachingWorkspace — Final Architecture Validation

**Date:** 2026-12-30
**Type:** Audit only, no code modifications
**Constraint:** Vercel Hobby + Firebase Spark, no payment card, no Render, no paid services

---

## 1. Confirmed Final Architecture

```
Frontend (Vercel Hobby) → Firebase Auth → Firestore (Spark)
                                         → RTDB (Spark)
                                         → Firebase Storage (Spark)
Backend (Vercel Serverless) → Gemini API (free tier)
                            → Wandbox (free)
Code Execution → Browser-native (Pyodide, tsc, iframe)
```

**No Render. No persistent backend. No Electron.**

---

## 2. Free-Tier Compatibility Matrix

| Component | Vercel Hobby | Firebase Spark | Free? | Card Required? | Notes |
|-----------|-------------|----------------|-------|----------------|-------|
| Vercel Serverless | 10s timeout, 100GB bandwidth | N/A | Yes | No (Hobby is free) | PDF generation may timeout |
| Firestore | N/A | 1GB storage, 50K reads/day, 20K writes/day | Yes | No | Composite indexes supported |
| Firebase Auth | N/A | Unlimited users | Yes | No | Email/password + Google |
| Firebase Storage | N/A | 5GB storage, 1GB/day transfer | Yes | No | Spark plan (no Blaze) |
| Firebase RTDB | N/A | 1GB storage, 10GB/month transfer | Yes | No | Rules deployed |
| Gemini API | Via backend | N/A | Yes (free tier) | No | Rate limited (15 RPM, 1500 RPD) |
| Wandbox | Yes | N/A | Yes | No | Cloud sandbox, no Docker |
| Pyodide (CDN) | Yes | N/A | Yes | No | ~10MB load from jsdelivr |
| jsdelivr CDN | Yes | N/A | Yes | No | Free CDN |

---

## 3. Infrastructure Blockers

### BLOCKED: Firebase Cloud Functions
- **Reason**: Requires Firebase Blaze (paid, card required)
- **Impact**: Background jobs (transcription, notes generation, PDF) cannot use Cloud Functions
- **Alternative**: Vercel Cron (free, but 10s timeout) or client-side processing

### BLOCKED: Paid TURN Servers
- **Reason**: WebRTC cross-network requires TURN for NAT traversal; free TURN is unreliable
- **Impact**: Video/audio may fail across different networks
- **Alternative**: STUN-only (works for same-network), document limitation

### BLOCKED: Firebase Storage Blaze
- **Reason**: Spark plan has 5GB limit and 1GB/day transfer
- **Impact**: Large PDF storage may hit limits
- **Alternative**: Compress PDFs, limit file sizes, use external free storage if needed

---

## 4. Feature Classification

### Fully Possible with Current Free Architecture
- Firebase Auth (email/password + Google OAuth)
- Firestore CRUD with security rules
- RTDB presence/chat/signaling
- Gemini AI (free tier, rate-limited)
- Pyodide Python execution (browser-native)
- TypeScript/JavaScript execution (browser-native)
- HTML/CSS/JS preview (browser-native)
- JSON/XML validation (browser-native)
- Markdown preview (browser-native)
- Wandbox code execution (cloud, free)
- Vercel serverless API routes
- Firebase Storage (Spark plan)

### Possible with Limitations
- **PDF Generation**: Vercel 10s timeout may cause failures for large PDFs. Alternative: client-side PDF generation via jsPDF.
- **WebRTC Video/Audio**: STUN-only works for same-network; cross-network requires TURN (paid). Document limitation.
- **Background Jobs**: Vercel Cron has 10s timeout. Heavy processing must be client-side or chunked.
- **Gemini API**: Free tier has rate limits (15 RPM, 1500 requests/day). Must handle quota errors gracefully.
- **File Uploads**: Vercel 4.5MB body limit. Large files need chunked upload or direct Firebase Storage upload.

### Requires Alternative Implementation
- **WebSocket Terminal**: Replaced by browser-based VirtualTerminal (already done in Phase 2B)
- **WebSocket Classroom**: Needs RTDB migration (Phase 2E in progress)
- **Docker Execution**: Replaced by Wandbox (already done)
- **Background Workers**: Need Vercel Cron or client-side processing

### Not Realistically Possible Under Strict No-Card Constraints
- **Firebase Cloud Functions**: Requires Blaze plan (card required)
- **Reliable Cross-Network WebRTC**: Requires paid TURN server
- **Unlimited Storage**: Firebase Spark has hard limits
- **High-Volume API**: Gemini free tier has daily caps

---

## 5. Security Issues

### Credential Audit
- `backend/.env` is **NOT tracked by Git** (properly gitignored)
- `.env.example` files contain only placeholder values
- **No real secrets committed to Git history**
- Firebase private key in current `.env` is a real value but not in git
- **Credential rotation NOT required** (no secrets leaked)

### Production API URL
- `frontend/.env` has `VITE_API_BASE_URL=http://localhost:4000/api` (local dev)
- Production must use relative `/api` or Vercel deployment URL
- **Action needed**: Set `VITE_API_BASE_URL` in Vercel environment variables

### Firestore Rules
- TeacherUid ownership enforced on all collections
- Students cannot access teacher projects
- **Status**: Secure

### RTDB Rules
- Authenticated access required
- Presence: write only by own uid
- **Status**: Secure (deployed)

### Gemini API Key
- Server-side only (`env.GEMINI_API_KEY`)
- Not exposed in frontend bundle
- **Status**: Secure

---

## 6. Exact Remaining Implementation Roadmap

### Phase 2F: Classroom RTDB Migration (HIGH PRIORITY)
1. Migrate presence to RTDB listeners
2. Migrate chat to RTDB
3. Migrate whiteboard sync to RTDB
4. Migrate WebRTC signaling to RTDB
5. Test with multiple users
6. Remove WebSocket classroom gateway

### Phase 2G: Background Job Replacement (MEDIUM PRIORITY)
1. Replace worker.ts with Vercel Cron
2. Move transcription to client-side or chunked processing
3. Move PDF generation to client-side (jsPDF) or chunked

### Phase 2H: Production Hardening (MEDIUM PRIORITY)
1. Update Vercel environment variables
2. Remove Render references (render.yaml, RENDER_ENV_SETUP.md)
3. Remove desktop app from production
4. Update Google OAuth credentials
5. Clean up build artifacts

### Phase 2I: Testing & Verification (LOW PRIORITY)
1. End-to-end multi-user classroom tests
2. Student access restriction verification
3. Performance testing under free-tier limits

---

## 7. Features That Cannot Be Delivered

Under strict no-card, no-paid-service constraints:

1. **Reliable cross-network video/audio**: Requires paid TURN server. STUN-only works for same-network only.
2. **Unlimited storage**: Firebase Spark has 5GB Storage, 1GB Firestore, 1GB RTDB limits.
3. **High-volume AI**: Gemini free tier caps at 1500 requests/day.
4. **Server-side background processing**: No Cloud Functions without Blaze. Vercel Cron has 10s timeout.
5. **Large file uploads**: Vercel 4.5MB body limit.

---

## 8. Honest Assessment

The TeachingWorkspace can be delivered as a **Vercel + Firebase only** application with the following caveats:

- **Video/audio**: Will work for same-network users (STUN). Cross-network reliability is limited without paid TURN.
- **Background processing**: Must be client-side or use Vercel Cron (10s timeout).
- **Storage**: Must respect Spark plan limits (5GB Storage, 1GB Firestore, 1GB RTDB).
- **AI**: Gemini free tier is sufficient for teaching use but has daily caps.

**No card-required services are needed.** All core functionality (auth, database, storage, AI, code execution) works within free tiers.

The main remaining work is:
1. Classroom RTDB migration (Phase 2F)
2. Background job replacement (Phase 2G)
3. Production hardening (Phase 2H)

---

*This validation was performed without modifying any code, deploying, or committing changes.*
