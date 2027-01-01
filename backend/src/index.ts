import http from 'http';
import { createApp } from './app';
import { env, isFirebaseConfigured, isGoogleOAuthConfigured, isGeminiConfigured } from './config/env';
import { startBackgroundJobRunner } from './services/jobRunnerService';
import { attachTerminalWebSocketServer } from './services/wsTerminalGateway';
import { createClassroomWebSocketServer } from './services/wsClassroomGateway';
import { createTranscriptionWebSocketServer } from './services/wsTranscriptionGateway';
import { cleanupAllDockerContainers } from './services/dockerExecutionProvider';

const app = createApp();
const server = http.createServer(app);
const terminalWss = attachTerminalWebSocketServer(server, false);
const classroomWss = createClassroomWebSocketServer();
const transcriptionWss = createTranscriptionWebSocketServer();

server.on('upgrade', (request, socket, head) => {
  const pathname = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`).pathname;
  if (pathname === '/ws/terminal') {
    terminalWss.handleUpgrade(request, socket, head, (ws) => {
      terminalWss.emit('connection', ws, request);
    });
  } else if (pathname === '/ws/classroom') {
    classroomWss.handleUpgrade(request, socket, head, (ws) => {
      classroomWss.emit('connection', ws, request);
    });
  } else if (pathname === '/ws/transcription') {
    transcriptionWss.handleUpgrade(request, socket, head, (ws) => {
      transcriptionWss.emit('connection', ws, request);
    });
  } else {
    socket.destroy();
  }
});

const shutdown = async () => {
  await cleanupAllDockerContainers();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(env.PORT, () => {
  console.log(`[API] AI Teaching Workspace backend listening on http://localhost:${env.PORT}`);
  console.log(`[API] WebSocket Terminal ready at ws://localhost:${env.PORT}/ws/terminal`);
  console.log(`[API] WebSocket Classroom ready at ws://localhost:${env.PORT}/ws/classroom`);
  console.log(`[API] Firebase configured: ${isFirebaseConfigured()}`);
  console.log(`[API] Google OAuth configured: ${isGoogleOAuthConfigured()}`);
  console.log(`[API] Gemini configured: ${isGeminiConfigured()}`);
  startBackgroundJobRunner();
});
