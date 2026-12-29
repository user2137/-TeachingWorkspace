import http from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { supportedLanguageSchema } from '@teaching-workspace/shared';
import { env, isFirebaseConfigured } from '../config/env';
import { getFirebaseAuth } from '../config/firebase';
import {
  closeInteractiveStdin,
  getInteractiveSession,
  startInteractiveSession,
  stopInteractiveSession,
  writeInteractiveInput,
} from '../services/interactiveRunner';
import {
  closeDockerStdin,
  getDockerSession,
  isDockerDaemonAvailable,
  startDockerInteractiveSession,
  stopDockerSession,
  writeDockerInput,
} from '../services/dockerExecutionProvider';

const wsMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('START_EXECUTION'),
    language: supportedLanguageSchema,
    sourceCode: z.string().max(200_000).optional(),
    files: z
      .array(
        z.object({
          name: z.string().min(1).max(100),
          language: supportedLanguageSchema,
          content: z.string().max(200_000),
        })
      )
      .max(20)
      .optional(),
    activeFileName: z.string().max(100).optional(),
    closeStdin: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('STDIN'),
    sessionId: z.string().min(1),
    data: z.string().max(50_000),
  }),
  z.object({
    type: z.literal('EOF'),
    sessionId: z.string().min(1),
  }),
  z.object({
    type: z.literal('STOP_EXECUTION'),
    sessionId: z.string().min(1),
  }),
  z.object({
    type: z.literal('RECONNECT_SESSION'),
    sessionId: z.string().min(1),
  }),
]);

async function authenticateWsRequest(req: http.IncomingMessage): Promise<string | null> {
  if (env.NODE_ENV !== 'production' && env.TEMP_BYPASS_AUTH) {
    return 'dev-teacher';
  }
  if (!isFirebaseConfigured()) {
    return null;
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const token = url.searchParams.get('token') || '';
  if (!token) return null;

  try {
    const decoded = await getFirebaseAuth().verifyIdToken(token);
    return decoded.uid;
  } catch {
    return null;
  }
}

export function attachTerminalWebSocketServer(server: http.Server, registerUpgrade = true): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  if (registerUpgrade) {
    server.on('upgrade', (request, socket, head) => {
      const pathname = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`).pathname;
      if (pathname === '/ws/terminal') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    });
  }

  wss.on('connection', async (ws: WebSocket, req: http.IncomingMessage) => {
    const uid = await authenticateWsRequest(req);
    if (!uid) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    let attachedSessionId: string | null = null;
    let attachedProvider: 'docker' | 'local' = 'local';
    let detachListeners: (() => void) | null = null;

    const sendJson = (payload: Record<string, unknown>) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
      }
    };

    const attachToSession = (
      sessionId: string,
      replayBuffer: boolean,
      providerOverride?: 'docker' | 'local'
    ) => {
      detachListeners?.();
      const dockerSess = getDockerSession(sessionId, uid);
      const localSess = getInteractiveSession(sessionId, uid);
      const session =
        providerOverride === 'docker'
          ? dockerSess
          : providerOverride === 'local'
          ? localSess
          : dockerSess || localSess;
      const resolvedProvider: 'docker' | 'local' = dockerSess ? 'docker' : 'local';

      if (!session) {
        sendJson({
          type: 'EXECUTION_ERROR',
          sessionId,
          error: 'Invalid or expired execution session.',
        });
        return;
      }

      attachedSessionId = sessionId;
      attachedProvider = resolvedProvider;

      if (replayBuffer) {
        if (session.stdoutBuffer) {
          sendJson({ type: 'STDOUT', sessionId, data: session.stdoutBuffer });
        }
        if (session.stderrBuffer) {
          sendJson({ type: 'STDERR', sessionId, data: session.stderrBuffer });
        }
        if (session.exited) {
          sendJson({
            type: session.timedOut ? 'EXECUTION_TIMEOUT' : 'EXECUTION_COMPLETED',
            sessionId,
            exitCode: session.exitCode,
            durationMs: Date.now() - session.startedAt,
          });
          return;
        }
      }

      const onStdout = (text: string) => {
        sendJson({ type: 'STDOUT', sessionId, data: text });
      };
      const onStderr = (text: string) => {
        sendJson({ type: 'STDERR', sessionId, data: text });
      };
      const onExit = (payload: {
        exitCode: number | null;
        timedOut: boolean;
        durationMs: number;
      }) => {
        sendJson({
          type: payload.timedOut ? 'EXECUTION_TIMEOUT' : 'EXECUTION_COMPLETED',
          sessionId,
          exitCode: payload.exitCode,
          durationMs: payload.durationMs,
        });
        cleanup();
      };

      const cleanup = () => {
        session.emitter.off('stdout', onStdout);
        session.emitter.off('stderr', onStderr);
        session.emitter.off('exit', onExit);
      };

      session.emitter.on('stdout', onStdout);
      session.emitter.on('stderr', onStderr);
      session.emitter.on('exit', onExit);
      detachListeners = cleanup;
    };

    ws.on('message', async (raw) => {
      try {
        const msg = wsMessageSchema.parse(JSON.parse(raw.toString('utf8')));

        if (msg.type === 'START_EXECUTION') {
          // Stop any previously active session owned by this socket
          if (attachedSessionId) {
            if (attachedProvider === 'docker') {
              stopDockerSession(attachedSessionId, uid);
            } else {
              stopInteractiveSession(attachedSessionId, uid);
            }
            detachListeners?.();
            attachedSessionId = null;
          }

          const mustUseDocker =
            env.NODE_ENV === 'production' || env.EXECUTION_PROVIDER === 'docker';
          const dockerUp =
            env.EXECUTION_PROVIDER !== 'local' ? await isDockerDaemonAvailable() : false;

          if (mustUseDocker && !dockerUp) {
            sendJson({
              type: 'EXECUTION_ERROR',
              error:
                'Docker execution sandbox is unavailable. Production requires Docker Engine to isolate untrusted code.',
            });
            return;
          }

          const useDocker = dockerUp && env.EXECUTION_PROVIDER !== 'local';
          const res = useDocker
            ? await startDockerInteractiveSession({
                teacherUid: uid,
                language: msg.language,
                sourceCode: msg.sourceCode,
                files: msg.files,
                activeFileName: msg.activeFileName,
                closeStdin: msg.closeStdin,
              })
            : await startInteractiveSession({
                teacherUid: uid,
                language: msg.language,
                sourceCode: msg.sourceCode,
                files: msg.files,
                activeFileName: msg.activeFileName,
                closeStdin: msg.closeStdin,
              });

          if (res.compileError) {
            sendJson({
              type: 'EXECUTION_ERROR',
              error: res.compileError,
              durationMs: res.executionTimeMs,
              isCompileError: true,
            });
            return;
          }

          if (!res.sessionId) {
            sendJson({
              type: 'EXECUTION_ERROR',
              error: 'Failed to start execution session.',
            });
            return;
          }

          sendJson({
            type: 'EXECUTION_STARTED',
            sessionId: res.sessionId,
            provider: useDocker ? 'docker' : 'local',
          });
          attachToSession(res.sessionId, true, useDocker ? 'docker' : 'local');
        } else if (msg.type === 'STDIN') {
          const ok = getDockerSession(msg.sessionId, uid)
            ? writeDockerInput(msg.sessionId, uid, msg.data)
            : writeInteractiveInput(msg.sessionId, uid, msg.data);
          if (!ok) {
            sendJson({
              type: 'EXECUTION_ERROR',
              sessionId: msg.sessionId,
              error: 'Cannot write stdin: program is not running.',
            });
          }
        } else if (msg.type === 'EOF') {
          if (getDockerSession(msg.sessionId, uid)) {
            closeDockerStdin(msg.sessionId, uid);
          } else {
            closeInteractiveStdin(msg.sessionId, uid);
          }
        } else if (msg.type === 'STOP_EXECUTION') {
          if (getDockerSession(msg.sessionId, uid)) {
            stopDockerSession(msg.sessionId, uid);
          } else {
            stopInteractiveSession(msg.sessionId, uid);
          }
        } else if (msg.type === 'RECONNECT_SESSION') {
          attachToSession(msg.sessionId, true);
        }
      } catch (err) {
        sendJson({
          type: 'EXECUTION_ERROR',
          error: err instanceof Error ? err.message : 'Invalid terminal message.',
        });
      }
    });

    ws.on('close', () => {
      detachListeners?.();
      // Terminate running process if client disconnects unexpectedly
      if (attachedSessionId) {
        if (attachedProvider === 'docker') {
          stopDockerSession(attachedSessionId, uid);
        } else {
          stopInteractiveSession(attachedSessionId, uid);
        }
      }
    });
  });

  return wss;
}
