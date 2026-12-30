# Phase 2: Code Studio Upgrade — Implementation Plan

## Current State Assessment

### Already Implemented (100+ features)
- Monaco Editor with syntax highlighting, folding, bracket matching, auto-indent
- Multi-file support with tabs and file explorer
- 11 languages: Python, C, C++, Java, JS, TS, Go, Rust, HTML, CSS
- Code execution via WebSocket (interactive) + HTTP fallback (Wandbox/Judge0)
- AI Code Analysis (Gemini) with findings, suggestions, inline decorations
- Project save/load from Firestore (teacherUid ownership)
- Terminal (xterm.js) with stdin/stdout/stderr
- Share code via shared links
- Font size controls, fullscreen, auto-detect language
- Meeting association for lecture code demos

### Gaps Identified (Need Implementation)
1. **No Pyodide** — Python runs server-side only (Wandbox/Judge0), not in browser
2. **No HTML/CSS/JS live preview** — no sandboxed iframe preview panel
3. **No virtual terminal** — terminal is xterm.js connected to backend WebSocket
4. **No virtual filesystem** — files are in-memory React state only
5. **No ZIP export/import** — only single file download
6. **No AI chat/explain** — only static analysis, no interactive AI assistant
7. **No PHP/Ruby/SQL/XML/Markdown execution** — not in language list
8. **No package support** — no NumPy/Pandas for Python
9. **No autosave** — manual save only
10. **No JSON validation** — JSON not in language list

---

## Implementation Plan (Incremental Phases)

### Phase 2A: Browser-Native Execution Engine (Foundation)

**Goal**: Add client-side execution for HTML, CSS, JavaScript, and JSON without server dependency.

**Files to create/modify:**
- `frontend/src/lib/execution/htmlPreview.ts` — Sandboxed iframe HTML/CSS/JS preview
- `frontend/src/lib/execution/jsRunner.ts` — Safe JS execution with console capture
- `frontend/src/lib/execution/jsonValidator.ts` — JSON parse + format

**Implementation:**
1. Create an iframe-based preview component that renders HTML/CSS/JS
2. Capture console.log/warn/error from iframe via postMessage
3. Implement device preview (desktop/tablet/mobile widths)
4. Add Run/Stop/Refresh buttons
5. Implement JSON validation and formatting

**Testing:**
- HTML: Render `<h1>Hello</h1>` → verify in preview
- CSS: Style changes reflect in preview
- JS: `console.log("test")` → appears in console panel
- JSON: Invalid JSON → shows error; valid JSON → formatted

### Phase 2B: Pyodide Python Integration

**Goal**: Run Python in the browser via WebAssembly (Pyodide).

**Dependencies to add:**
- `pyodide` (npm package, ~10MB, lazy-loaded)

**Files to create/modify:**
- `frontend/src/lib/execution/pyodideRunner.ts` — Pyodide loader + runner
- Update `CodeStudioPage.tsx` — Add Python execution path

**Implementation:**
1. Lazy-load Pyodide from CDN on first Python execution
2. Capture stdout/stderr via Pyodide's `runPythonAsync`
3. Support `print()` output capture
4. Show loading indicator during Pyodide init (~3-5s first load)
5. Cache Pyodide instance for subsequent runs
6. Add "Reset Runtime" button
7. Preload common packages: numpy, pandas, matplotlib, sympy
8. Handle package import errors gracefully

**Testing:**
- `print("Hello")` → "Hello" in output
- `import numpy as np; print(np.array([1,2,3]))` → array output
- `1/0` → ZeroDivisionError in stderr
- Reset runtime → clears state
- Package not available → clear error message

### Phase 2C: Virtual Filesystem + Terminal

**Goal**: Browser-based virtual filesystem and terminal commands.

**Files to create/modify:**
- `frontend/src/lib/vfs/virtualFs.ts` — In-memory file system
- `frontend/src/lib/terminal/commands.ts` — Terminal command implementations
- `frontend/src/components/VirtualTerminal.tsx` — Terminal UI (replace WebSocket dependency)
- Update `CodeStudioPage.tsx` — Wire virtual terminal

**Implementation:**
1. Create in-memory VFS with directories and files
2. Implement commands: help, clear, echo, pwd, ls, mkdir, touch, cat, date, whoami
3. Implement `python` command (routes to Pyodide)
4. Terminal history (up/down arrows)
5. Tab completion for file names
6. Clear "simulated terminal" disclaimer

**Testing:**
- `mkdir test && cd test && touch file.txt && ls` → shows file.txt
- `echo "hello" > file.txt && cat file.txt` → "hello"
- `python -c "print(42)"` → "42"
- `rm nonexistent` → error message
- `help` → lists all commands

### Phase 2D: Multi-Language Support Matrix

**Goal**: Add execution support for additional languages where possible.

**Language Support Matrix (Target):**

| Language | Execution | Method | Status |
|----------|-----------|--------|--------|
| HTML | ✅ Live preview | Sandboxed iframe | Implement |
| CSS | ✅ Live preview | Sandboxed iframe | Implement |
| JavaScript | ✅ Browser | eval in iframe | Implement |
| Python | ✅ Browser (Pyodide) | WebAssembly | Implement |
| JSON | ✅ Validation | JSON.parse | Implement |
| TypeScript | ✅ Transpile + run | Monaco TS compiler → JS | Implement |
| Markdown | ✅ Preview | marked.js | Implement |
| XML | ✅ Validation | DOMParser | Implement |
| C | ⚠️ Cloud (Wandbox) | HTTP API | Already works |
| C++ | ⚠️ Cloud (Wandbox) | HTTP API | Already works |
| Java | ⚠️ Cloud (Wandbox) | HTTP API | Already works |
| Go | ⚠️ Cloud (Wandbox) | HTTP API | Already works |
| Rust | ⚠️ Cloud (Wandbox) | HTTP API | Already works |
| PHP | ⚠️ Cloud (Wandbox) | HTTP API | Add |
| Ruby | ⚠️ Cloud (Wandbox) | HTTP API | Add |
| SQL | ❌ Editing only | N/A | Not executable in browser |

**Implementation:**
1. Add PHP, Ruby to Wandbox compiler mapping
2. Add TypeScript transpilation using Monaco's built-in TS compiler
3. Add Markdown preview using marked.js
4. Add XML validation using DOMParser
5. Add JSON validation and formatting
6. Update language templates and icons

### Phase 2E: Project Management Enhancements

**Goal**: Add ZIP export/import, autosave, and project management.

**Dependencies to add:**
- `jszip` (ZIP creation/extraction)

**Implementation:**
1. ZIP export: Create ZIP from all project files
2. ZIP import: Extract ZIP into project files
3. Autosave: Save to Firestore every 30s if changes detected
4. Save status indicator (saved/saving/unsaved)
5. Project rename/delete with confirmation
6. Folder creation in file explorer

### Phase 2F: AI Coding Assistant Enhancement

**Goal**: Add interactive AI chat for code explanation, debugging, and generation.

**Implementation:**
1. Add chat panel in Code Studio
2. Reuse existing Gemini integration (via `/code/analyze` or new `/code/ai-chat` endpoint)
3. Support: explain code, find bugs, suggest fixes, generate code, add comments
4. Context-aware (sends current file content to AI)
5. Streaming responses where possible

### Phase 2G: Cloud Integration & Sharing

**Goal**: Preserve cloud save/load and classroom sharing.

**Implementation:**
1. Ensure Firestore project save/load works (already implemented)
2. Ensure teacherUid ownership checks (already implemented)
3. Add shared code viewing for students (already have share links)
4. Add classroom code demonstration (already have meeting association)

---

## Language Support Matrix (Final Target)

| Language | Editor | Execution | Package Support | Terminal | Status |
|----------|--------|-----------|-----------------|---------|--------|
| HTML | ✅ Monaco | ✅ Live preview (iframe) | N/A | N/A | Full |
| CSS | ✅ Monaco | ✅ Live preview (iframe) | N/A | N/A | Full |
| JavaScript | ✅ Monaco | ✅ Browser (iframe) | N/A | N/A | Full |
| TypeScript | ✅ Monaco | ✅ Transpile → JS | N/A | N/A | Full |
| Python | ✅ Monaco | ✅ Pyodide (WASM) | ✅ NumPy, Pandas, etc. | ✅ python command | Full |
| JSON | ✅ Monaco | ✅ Validation | N/A | N/A | Full |
| XML | ✅ Monaco | ✅ Validation | N/A | N/A | Full |
| Markdown | ✅ Monaco | ✅ Preview | N/A | N/A | Full |
| C | ✅ Monaco | ⚠️ Cloud (Wandbox) | N/A | ⚠️ Cloud | Partial |
| C++ | ✅ Monaco | ⚠️ Cloud (Wandbox) | N/A | ⚠️ Cloud | Partial |
| Java | ✅ Monaco | ⚠️ Cloud (Wandbox) | N/A | ⚠️ Cloud | Partial |
| Go | ✅ Monaco | ⚠️ Cloud (Wandbox) | N/A | ⚠️ Cloud | Partial |
| Rust | ✅ Monaco | ⚠️ Cloud (Wandbox) | N/A | ⚠️ Cloud | Partial |
| PHP | ✅ Monaco | ⚠️ Cloud (Wandbox) | N/A | ⚠️ Cloud | Partial |
| Ruby | ✅ Monaco | ⚠️ Cloud (Wandbox) | N/A | ⚠️ Cloud | Partial |
| SQL | ✅ Monaco | ❌ Editing only | N/A | N/A | Editing only |

---

## Implementation Order

1. **Phase 2A**: HTML/CSS/JS live preview (browser-native, no dependencies)
2. **Phase 2B**: Pyodide Python integration (high value, browser-native)
3. **Phase 2C**: Virtual filesystem + terminal (browser-native)
4. **Phase 2D**: Additional languages (PHP, Ruby, TS transpile, Markdown, XML, JSON)
5. **Phase 2E**: Project management (ZIP, autosave)
6. **Phase 2F**: AI coding assistant enhancement
7. **Phase 2G**: Cloud integration verification

Each phase will be implemented, tested, and committed separately.

---

## Dependencies to Add

| Package | Purpose | Size | Source |
|---------|---------|------|--------|
| `pyodide` | Python in browser | ~10MB (lazy-loaded from CDN) | npm |
| `jszip` | ZIP export/import | ~100KB | npm |
| `marked` | Markdown preview | ~30KB | npm |

All dependencies are free and browser-compatible. No card-required services.

---

## Files to Modify

| File | Changes |
|------|---------|
| `frontend/src/pages/CodeStudioPage.tsx` | Add preview panel, Pyodide integration, virtual terminal, autosave |
| `frontend/src/components/InteractiveTerminal.tsx` | Replace with virtual terminal |
| `frontend/src/components/CodeEditor.tsx` | Add Monaco config (already exists) |
| `backend/src/routes/code.ts` | Add PHP, Ruby to Wandbox mapping |
| `shared/src/types.ts` | Add new language types if needed |

## New Files to Create

| File | Purpose |
|------|---------|
| `frontend/src/lib/execution/htmlPreview.ts` | Sandboxed iframe preview |
| `frontend/src/lib/execution/jsRunner.ts` | Safe JS execution |
| `frontend/src/lib/execution/pyodideRunner.ts` | Pyodide loader + runner |
| `frontend/src/lib/execution/jsonValidator.ts` | JSON validation |
| `frontend/src/lib/vfs/virtualFs.ts` | Virtual filesystem |
| `frontend/src/lib/terminal/commands.ts` | Terminal commands |
| `frontend/src/components/VirtualTerminal.tsx` | Terminal UI |
| `frontend/src/components/LivePreview.tsx` | Preview panel |

---

## Do Not

- Do not remove existing Code Studio features
- Do not replace working UI with dummy interfaces
- Do not use mock data
- Do not claim language support without testing
- Do not introduce paid services
- Do not require local server or desktop software

---

**Ready to implement Phase 2A (HTML/CSS/JS live preview) first.**