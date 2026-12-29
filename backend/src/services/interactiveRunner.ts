import { ChildProcessWithoutNullStreams, execFile, execFileSync, spawn } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { EventEmitter } from 'events';
import { CodeFile, SupportedLanguage } from '@teaching-workspace/shared';

export interface InteractiveSession {
  id: string;
  teacherUid: string;
  workDir: string;
  process: ChildProcessWithoutNullStreams | null;
  emitter: EventEmitter;
  stdoutBuffer: string;
  stderrBuffer: string;
  exited: boolean;
  exitCode: number | null;
  timedOut: boolean;
  startedAt: number;
  timer?: NodeJS.Timeout;
  totalOutputBytes: number;
}

const sessions = new Map<string, InteractiveSession>();
const MAX_RUN_MS = 60_000;
const COMPILE_TIMEOUT_MS = 15_000;
const MAX_OUTPUT_BYTES = 1024 * 1024; // 1 MB output cap per session

// Forces zero-buffering on stdout/stderr for C & C++ programs even over OS pipes
const UNBUFFERED_C_PREINIT = `
#include <stdio.h>
__attribute__((constructor))
static void __tw_unbuffer_io(void) {
  setvbuf(stdout, NULL, _IONBF, 0);
  setvbuf(stderr, NULL, _IONBF, 0);
}
`;

function resolveMatchingJavaBinary(): string {
  try {
    const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
    const out = execFileSync(cmd, ['javac'], { encoding: 'utf8' }).trim();
    const firstLine = out.split(/\r?\n/)[0]?.trim();
    if (firstLine) {
      const binName = process.platform === 'win32' ? 'java.exe' : 'java';
      return path.join(path.dirname(firstLine), binName);
    }
  } catch {
    // Fallback to PATH
  }
  return 'java';
}

const JAVA_BIN = resolveMatchingJavaBinary();

/**
 * Strip all backend secrets (Firebase, Gemini, Google OAuth, Encryption keys)
 * from child process environment so user code cannot read server credentials.
 */
function buildSanitizedEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH || '',
    SystemRoot: process.env.SystemRoot || '',
    TEMP: process.env.TEMP || os.tmpdir(),
    TMP: process.env.TMP || os.tmpdir(),
    NO_COLOR: '1',
    FORCE_COLOR: '0',
    NODE_DISABLE_COLORS: '1',
    PYTHONUNBUFFERED: '1',
    ...extra,
  };
}

/**
 * Sanitize filenames to prevent path traversal or command injection.
 */
export function sanitizeProjectFileName(rawName: string): string {
  const trimmed = rawName.trim();
  if (
    !trimmed ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('..') ||
    !/^[a-zA-Z0-9._-]+$/.test(trimmed)
  ) {
    throw new Error(`Invalid file name: "${rawName}"`);
  }
  return trimmed;
}

function killProcessTree(child: ChildProcessWithoutNullStreams) {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], () => {
      try {
        child.kill('SIGKILL');
      } catch {
        // Already exited
      }
    });
  } else {
    try {
      child.kill('SIGKILL');
    } catch {
      // Already exited
    }
  }
}

function runCompile(
  command: string,
  args: string[],
  cwd: string
): Promise<{ ok: boolean; output: string; durationMs: number }> {
  return new Promise((resolve) => {
    const start = Date.now();
    const child = spawn(command, args, {
      cwd,
      windowsHide: true,
      env: buildSanitizedEnv(),
    });
    let output = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve({
        ok: false,
        output: 'Compilation timed out after 15 seconds.',
        durationMs: Date.now() - start,
      });
    }, COMPILE_TIMEOUT_MS);

    child.stdout.on('data', (d: Buffer) => (output += d.toString('utf8')));
    child.stderr.on('data', (d: Buffer) => (output += d.toString('utf8')));
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, output: err.message, durationMs: Date.now() - start });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, output, durationMs: Date.now() - start });
    });
  });
}

function detectJavaMainClass(files: CodeFile[], activeFileName?: string): string {
  const active = files.find(
    (f) => f.name === activeFileName && /public\s+static\s+void\s+main\s*\(/.test(f.content)
  );
  if (active) {
    const match = active.content.match(/\b(?:public\s+)?class\s+(\w+)/);
    if (match) return match[1];
    return active.name.replace(/\.java$/i, '');
  }

  for (const f of files) {
    if (/public\s+static\s+void\s+main\s*\(/.test(f.content)) {
      const match = f.content.match(/\b(?:public\s+)?class\s+(\w+)/);
      if (match) return match[1];
      return f.name.replace(/\.java$/i, '');
    }
  }
  return 'Main';
}

export async function startInteractiveSession(params: {
  teacherUid: string;
  language: SupportedLanguage;
  sourceCode?: string;
  files?: CodeFile[];
  activeFileName?: string;
  closeStdin?: boolean;
  timeoutMs?: number;
}): Promise<{
  sessionId?: string;
  compileError?: string;
  executionTimeMs?: number;
}> {
  const projectFiles: CodeFile[] =
    params.files && params.files.length > 0
      ? params.files
      : [
          {
            name:
              params.activeFileName ||
              (params.language === 'java'
                ? 'Main.java'
                : params.language === 'cpp'
                ? 'main.cpp'
                : params.language === 'c'
                ? 'main.c'
                : params.language === 'javascript'
                ? 'main.js'
                : params.language === 'typescript'
                ? 'main.ts'
                : 'main.py'),
            language: params.language,
            content: params.sourceCode || '',
          },
        ];

  if (projectFiles.every((f) => !f.content.trim())) {
    return { compileError: 'Source code is empty. Write some code before running.' };
  }

  const id = crypto.randomUUID();
  const workDir = path.join(os.tmpdir(), `tw-interactive-${id}`);
  await fs.mkdir(workDir, { recursive: true });

  let runCommand = '';
  let runArgs: string[] = [];
  const extraEnv: Record<string, string> = {};

  try {
    // Write all sanitized project files into the isolated working directory
    const writtenNames: string[] = [];
    for (const f of projectFiles) {
      const safeName = sanitizeProjectFileName(f.name);
      writtenNames.push(safeName);
      await fs.writeFile(path.join(workDir, safeName), f.content, 'utf8');
    }

    const activeSafe = params.activeFileName
      ? sanitizeProjectFileName(params.activeFileName)
      : writtenNames[0];

    if (params.language === 'python') {
      const entry = writtenNames.includes('main.py')
        ? 'main.py'
        : writtenNames.find((n) => n.endsWith('.py')) || activeSafe;
      runCommand = 'python';
      runArgs = ['-u', path.join(workDir, entry)];
      extraEnv.PYTHONPATH = workDir;
    } else if (params.language === 'javascript') {
      const entry = writtenNames.includes('index.js')
        ? 'index.js'
        : writtenNames.includes('main.js')
        ? 'main.js'
        : writtenNames.find((n) => n.endsWith('.js')) || activeSafe;
      runCommand = 'node';
      runArgs = [path.join(workDir, entry)];
    } else if (params.language === 'typescript') {
      const entry = writtenNames.includes('index.ts')
        ? 'index.ts'
        : writtenNames.includes('main.ts')
        ? 'main.ts'
        : writtenNames.find((n) => n.endsWith('.ts')) || activeSafe;
      runCommand = 'node';
      runArgs = [path.join(workDir, entry)];
    } else if (params.language === 'c' || params.language === 'cpp') {
      const isCpp = params.language === 'cpp';
      const compiler = isCpp ? 'g++' : 'gcc';
      const sourceFiles = writtenNames.filter((n) =>
        isCpp ? /\.(cpp|cc|cxx|c)$/i.test(n) : /\.c$/i.test(n)
      );

      if (sourceFiles.length === 0) {
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
        return {
          compileError: `No ${isCpp ? '.cpp' : '.c'} source files found in project.`,
        };
      }

      // Inject zero-buffering pre-init C object so printf/cout prompts flush immediately
      const preinitFile = '__tw_unbuffer.c';
      await fs.writeFile(path.join(workDir, preinitFile), UNBUFFERED_C_PREINIT, 'utf8');

      const outExe = path.join(
        workDir,
        process.platform === 'win32' ? 'main.exe' : 'main.out'
      );

      const compileArgs = [
        ...sourceFiles.map((f) => path.join(workDir, f)),
        path.join(workDir, preinitFile),
        '-I',
        workDir,
        '-o',
        outExe,
      ];

      const compile = await runCompile(compiler, compileArgs, workDir);
      if (!compile.ok) {
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
        return { compileError: compile.output, executionTimeMs: compile.durationMs };
      }
      runCommand = outExe;
      runArgs = [];
    } else if (params.language === 'java') {
      const javaFiles = writtenNames.filter((n) => /\.java$/i.test(n));
      if (javaFiles.length === 0) {
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
        return { compileError: 'No .java source files found in project.' };
      }

      const compile = await runCompile(
        'javac',
        javaFiles.map((f) => path.join(workDir, f)),
        workDir
      );
      if (!compile.ok) {
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
        return { compileError: compile.output, executionTimeMs: compile.durationMs };
      }

      const mainClass = detectJavaMainClass(projectFiles, activeSafe);
      runCommand = JAVA_BIN;
      runArgs = ['-cp', workDir, mainClass];
    } else if (params.language === 'go') {
      const goFile = writtenNames.find((n) => n.endsWith('.go')) || activeSafe;
      runCommand = 'go';
      runArgs = ['run', path.join(workDir, goFile)];
    } else if (params.language === 'rust') {
      const rsFile = writtenNames.find((n) => n.endsWith('.rs')) || activeSafe;
      const outExe = path.join(
        workDir,
        process.platform === 'win32' ? 'main.exe' : 'main.out'
      );
      const compile = await runCompile('rustc', [path.join(workDir, rsFile), '-o', outExe], workDir);
      if (!compile.ok) {
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
        return { compileError: compile.output, executionTimeMs: compile.durationMs };
      }
      runCommand = outExe;
      runArgs = [];
    }
  } catch (err) {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    throw err;
  }

  const emitter = new EventEmitter();
  const child = spawn(runCommand, runArgs, {
    cwd: workDir,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: buildSanitizedEnv(extraEnv),
  });

  const session: InteractiveSession = {
    id,
    teacherUid: params.teacherUid,
    workDir,
    process: child,
    emitter,
    stdoutBuffer: '',
    stderrBuffer: '',
    exited: false,
    exitCode: null,
    timedOut: false,
    startedAt: Date.now(),
    totalOutputBytes: 0,
  };

  sessions.set(id, session);

  if (params.closeStdin) {
    child.stdin.end();
  }

  const effectiveTimeout = Math.min(params.timeoutMs ?? MAX_RUN_MS, MAX_RUN_MS);
  session.timer = setTimeout(() => {
    session.timedOut = true;
    killProcessTree(child);
  }, effectiveTimeout);

  child.stdout.on('data', (chunk: Buffer) => {
    if (session.totalOutputBytes >= MAX_OUTPUT_BYTES) return;
    const text = chunk.toString('utf8');
    session.totalOutputBytes += Buffer.byteLength(text);
    session.stdoutBuffer += text;
    emitter.emit('stdout', text);
  });

  child.stderr.on('data', (chunk: Buffer) => {
    if (session.totalOutputBytes >= MAX_OUTPUT_BYTES) return;
    const text = chunk.toString('utf8');
    session.totalOutputBytes += Buffer.byteLength(text);
    session.stderrBuffer += text;
    emitter.emit('stderr', text);
  });

  child.on('error', (err) => {
    const msg = err.message;
    session.stderrBuffer += msg;
    emitter.emit('stderr', msg);
  });

  child.on('close', (code) => {
    if (session.timer) clearTimeout(session.timer);
    session.exited = true;
    session.exitCode = code;
    session.process = null;
    emitter.emit('exit', {
      exitCode: code,
      timedOut: session.timedOut,
      durationMs: Date.now() - session.startedAt,
    });
    setTimeout(() => {
      sessions.delete(id);
      fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }, 30_000);
  });

  return { sessionId: id };
}

export function getInteractiveSession(sessionId: string, uid: string): InteractiveSession | null {
  const s = sessions.get(sessionId);
  if (!s || s.teacherUid !== uid) return null;
  return s;
}

export function writeInteractiveInput(
  sessionId: string,
  uid: string,
  input: string
): boolean {
  const s = getInteractiveSession(sessionId, uid);
  if (!s || !s.process || s.exited) return false;
  s.process.stdin.write(input);
  return true;
}

export function stopInteractiveSession(sessionId: string, uid: string): boolean {
  const s = getInteractiveSession(sessionId, uid);
  if (!s || !s.process || s.exited) return false;
  killProcessTree(s.process);
  return true;
}

export function closeInteractiveStdin(sessionId: string, uid: string): boolean {
  const s = getInteractiveSession(sessionId, uid);
  if (!s || !s.process || s.exited) return false;
  s.process.stdin.end();
  return true;
}
