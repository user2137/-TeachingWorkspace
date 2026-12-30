import { ChildProcessWithoutNullStreams, execFile, spawn } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { EventEmitter } from 'events';
import { CodeFile, SupportedLanguage } from '@teaching-workspace/shared';
import { env } from '../config/env';
import {
  InteractiveSession,
  sanitizeProjectFileName,
} from './interactiveRunner';

const dockerSessions = new Map<string, InteractiveSession & { containerName: string }>();

const UNBUFFERED_C_PREINIT = `
#include <stdio.h>
__attribute__((constructor))
static void __tw_unbuffer_io(void) {
  setvbuf(stdout, NULL, _IONBF, 0);
  setvbuf(stderr, NULL, _IONBF, 0);
}
`;

export function getDockerImageForLanguage(language: SupportedLanguage): string {
  switch (language) {
    case 'c':
    case 'cpp':
      return env.DOCKER_IMAGE_C_CPP;
    case 'python':
      return env.DOCKER_IMAGE_PYTHON;
    case 'java':
      return env.DOCKER_IMAGE_JAVA;
    case 'javascript':
    case 'typescript':
      return env.DOCKER_IMAGE_NODE;
    case 'go':
      return 'golang:1.23-bookworm';
    case 'rust':
      return 'rust:1.82-bookworm';
    case 'html':
    case 'css':
      return env.DOCKER_IMAGE_NODE;
    default:
      throw new Error(`No Docker image for language: ${language}`);
  }
}

export async function isDockerDaemonAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    execFile('docker', ['info', '--format', '{{.ServerVersion}}'], { timeout: 2500 }, (err) => {
      resolve(!err);
    });
  });
}

export interface DockerRunArgsOptions {
  containerName: string;
  workDir: string;
  image: string;
  command: string[];
  interactive?: boolean;
}

/**
 * Builds hardened `docker run` arguments enforcing non-root execution,
 * CPU/memory/PID limits, read-only rootfs, disabled network, dropped capabilities,
 * and no privilege escalation.
 */
export function buildDockerRunArgs(opts: DockerRunArgsOptions): string[] {
  const args = [
    'run',
    '--rm',
    '--name',
    opts.containerName,
    ...(opts.interactive !== false ? ['-i'] : []),
    '--user',
    '10001:10001',
    `--cpus=${env.DOCKER_CPU_LIMIT}`,
    `--memory=${env.DOCKER_MEMORY_MB}m`,
    `--memory-swap=${env.DOCKER_MEMORY_MB}m`,
    `--pids-limit=${env.DOCKER_PIDS_LIMIT}`,
    '--network=none',
    '--read-only',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges:true',
    '--tmpfs',
    `/tmp:rw,noexec,nosuid,size=${env.DOCKER_WORKSPACE_MB}m`,
    '--mount',
    `type=bind,src=${opts.workDir},dst=/workspace`,
    '--workdir',
    '/workspace',
    '-e',
    'NO_COLOR=1',
    '-e',
    'FORCE_COLOR=0',
    '-e',
    'NODE_DISABLE_COLORS=1',
    '-e',
    'PYTHONUNBUFFERED=1',
    opts.image,
    ...opts.command,
  ];
  return args;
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

function runDockerCompile(
  workDir: string,
  image: string,
  compileCmd: string[]
): Promise<{ ok: boolean; output: string; durationMs: number }> {
  const compileContainer = `tw-compile-${crypto.randomUUID().slice(0, 12)}`;
  const args = buildDockerRunArgs({
    containerName: compileContainer,
    workDir,
    image,
    command: compileCmd,
    interactive: false,
  });

  return new Promise((resolve) => {
    const start = Date.now();
    const child = spawn('docker', args, { windowsHide: true });
    let output = '';
    const timer = setTimeout(() => {
      execFile('docker', ['rm', '-f', compileContainer], () => undefined);
      child.kill('SIGKILL');
      resolve({
        ok: false,
        output: 'Container compilation timed out after 15 seconds.',
        durationMs: Date.now() - start,
      });
    }, 15_000);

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

export async function startDockerInteractiveSession(params: {
  teacherUid: string;
  language: SupportedLanguage;
  sourceCode?: string;
  files?: CodeFile[];
  activeFileName?: string;
  closeStdin?: boolean;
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
            name: params.activeFileName || 'main.py',
            language: params.language,
            content: params.sourceCode || '',
          },
        ];

  if (projectFiles.every((f) => !f.content.trim())) {
    return { compileError: 'Source code is empty. Write some code before running.' };
  }

  const id = crypto.randomUUID();
  const containerName = `tw-exec-${id.slice(0, 12)}`;
  const workDir = path.join(os.tmpdir(), `tw-docker-${id}`);
  await fs.mkdir(workDir, { recursive: true, mode: 0o777 });

  const image = getDockerImageForLanguage(params.language);
  let runCmd: string[] = [];

  try {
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
      runCmd = ['python3', '-u', `/workspace/${entry}`];
    } else if (params.language === 'javascript' || params.language === 'typescript') {
      const entry = writtenNames.includes('index.js')
        ? 'index.js'
        : writtenNames.includes('main.js')
        ? 'main.js'
        : activeSafe;
      runCmd = ['node', `/workspace/${entry}`];
    } else if (params.language === 'c' || params.language === 'cpp') {
      const isCpp = params.language === 'cpp';
      const compiler = isCpp ? 'g++' : 'gcc';
      const sourceFiles = writtenNames.filter((n) =>
        isCpp ? /\.(cpp|cc|cxx|c)$/i.test(n) : /\.c$/i.test(n)
      );
      if (sourceFiles.length === 0) {
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
        return { compileError: `No ${isCpp ? '.cpp' : '.c'} source files found.` };
      }

      await fs.writeFile(path.join(workDir, '__tw_unbuffer.c'), UNBUFFERED_C_PREINIT, 'utf8');
      const compile = await runDockerCompile(workDir, image, [
        compiler,
        ...sourceFiles.map((f) => `/workspace/${f}`),
        '/workspace/__tw_unbuffer.c',
        '-I',
        '/workspace',
        '-o',
        '/workspace/main.out',
      ]);
      if (!compile.ok) {
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
        return { compileError: compile.output, executionTimeMs: compile.durationMs };
      }
      runCmd = ['/workspace/main.out'];
    } else if (params.language === 'java') {
      const javaFiles = writtenNames.filter((n) => /\.java$/i.test(n));
      if (javaFiles.length === 0) {
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
        return { compileError: 'No .java source files found.' };
      }

      const compile = await runDockerCompile(workDir, image, [
        'javac',
        '-d',
        '/workspace',
        ...javaFiles.map((f) => `/workspace/${f}`),
      ]);
      if (!compile.ok) {
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
        return { compileError: compile.output, executionTimeMs: compile.durationMs };
      }
      const mainClass = detectJavaMainClass(projectFiles, activeSafe);
      runCmd = ['java', '-cp', '/workspace', mainClass];
    }
  } catch (err) {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    throw err;
  }

  const dockerArgs = buildDockerRunArgs({
    containerName,
    workDir,
    image,
    command: runCmd,
    interactive: true,
  });

  const emitter = new EventEmitter();
  const child = spawn('docker', dockerArgs, {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  }) as ChildProcessWithoutNullStreams;

  const session: InteractiveSession & { containerName: string } = {
    id,
    teacherUid: params.teacherUid,
    workDir,
    containerName,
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

  dockerSessions.set(id, session);

  if (params.closeStdin) {
    child.stdin.end();
  }

  session.timer = setTimeout(() => {
    session.timedOut = true;
    execFile('docker', ['rm', '-f', containerName], () => undefined);
    child.kill('SIGKILL');
  }, env.DOCKER_TIMEOUT_SEC * 1000);

  child.stdout.on('data', (chunk: Buffer) => {
    if (session.totalOutputBytes >= 1024 * 1024) return;
    const text = chunk.toString('utf8');
    session.totalOutputBytes += Buffer.byteLength(text);
    session.stdoutBuffer += text;
    emitter.emit('stdout', text);
  });

  child.stderr.on('data', (chunk: Buffer) => {
    if (session.totalOutputBytes >= 1024 * 1024) return;
    const text = chunk.toString('utf8');
    session.totalOutputBytes += Buffer.byteLength(text);
    session.stderrBuffer += text;
    emitter.emit('stderr', text);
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
      dockerSessions.delete(id);
      fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }, 30_000);
  });

  return { sessionId: id };
}

export function getDockerSession(sessionId: string, uid: string) {
  const s = dockerSessions.get(sessionId);
  if (!s || s.teacherUid !== uid) return null;
  return s;
}

export function writeDockerInput(sessionId: string, uid: string, data: string): boolean {
  const s = getDockerSession(sessionId, uid);
  if (!s || !s.process || s.exited) return false;
  s.process.stdin.write(data);
  return true;
}

export function closeDockerStdin(sessionId: string, uid: string): boolean {
  const s = getDockerSession(sessionId, uid);
  if (!s || !s.process || s.exited) return false;
  s.process.stdin.end();
  return true;
}

export function stopDockerSession(sessionId: string, uid: string): boolean {
  const s = getDockerSession(sessionId, uid);
  if (!s || s.exited) return false;
  execFile('docker', ['rm', '-f', s.containerName], () => undefined);
  s.process?.kill('SIGKILL');
  return true;
}

export async function cleanupAllDockerContainers(): Promise<void> {
  for (const [, s] of dockerSessions) {
    execFile('docker', ['rm', '-f', s.containerName], () => undefined);
    s.process?.kill('SIGKILL');
  }
}
