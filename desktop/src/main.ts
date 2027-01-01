import {
  app,
  BrowserWindow,
  WebContentsView,
  ipcMain,
  session,
  desktopCapturer,
} from 'electron';
import http from 'http';
import fs from 'fs';
import path from 'path';

const GOOGLE_MEET_HOME = 'https://meet.google.com/home?authuser=0';
const MEET_PARTITION = 'persist:google-meet';
const IS_SMOKE_TEST = process.argv.includes('--smoke-test');

let mainWindow: BrowserWindow | null = null;
let meetView: WebContentsView | null = null;
let staticServer: http.Server | null = null;
let isMeetMounted = false;
let meetInitialized = false;

interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

function sanitizeBounds(b: Bounds): Bounds {
  return {
    x: Math.max(0, Math.round(b.x)),
    y: Math.max(0, Math.round(b.y)),
    width: Math.max(0, Math.round(b.width)),
    height: Math.max(0, Math.round(b.height)),
  };
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
  };
  return map[ext] || 'application/octet-stream';
}

function resolveFrontendDistDir(): string | null {
  const candidates = [
    path.join(process.resourcesPath || '', 'frontend-dist'),
    path.resolve(__dirname, '../../frontend/dist'),
  ];
  return candidates.find((p) => p && fs.existsSync(path.join(p, 'index.html'))) || null;
}

async function resolveAppStartUrl(): Promise<string> {
  if (process.env.DESKTOP_START_URL) {
    return process.env.DESKTOP_START_URL;
  }

  // Prefer dev Vite server if running
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    const res = await fetch('http://localhost:5173', { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) return 'http://localhost:5173';
  } catch {
    // Dev server not running; serve built frontend/dist locally
  }

  const distDir = resolveFrontendDistDir();
  if (!distDir) {
    return 'http://localhost:5173';
  }

  staticServer = http.createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    const safeRel = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
    let target = path.join(distDir, safeRel === '/' || safeRel === '\\' ? 'index.html' : safeRel);
    if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      target = path.join(distDir, 'index.html');
    }
    res.writeHead(200, { 'Content-Type': getMimeType(target) });
    fs.createReadStream(target).pipe(res);
  });

  await new Promise<void>((resolve) => staticServer!.listen(0, '127.0.0.1', resolve));
  const addr = staticServer.address() as { port: number };
  return `http://127.0.0.1:${addr.port}`;
}

function configureMeetSession() {
  const meetSession = session.fromPartition(MEET_PARTITION);

  const allowedPermissions = new Set([
    'media',
    'mediaKeySystem',
    'display-capture',
    'notifications',
    'fullscreen',
    'clipboard-sanitized-write',
    'clipboard-read',
  ]);

  meetSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(allowedPermissions.has(permission));
  });

  meetSession.setPermissionCheckHandler((_webContents, permission) => {
    return allowedPermissions.has(permission);
  });

  // Enable native screen sharing inside Google Meet WebContentsView
  meetSession.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({
          types: ['screen', 'window'],
        });
        if (sources.length > 0) {
          callback({ video: sources[0], audio: 'loopback' });
        } else {
          callback({});
        }
      } catch {
        callback({});
      }
    },
    { useSystemPicker: true }
  );
}

function emitNavState() {
  if (!mainWindow || !meetView) return;
  const wc = meetView.webContents;
  mainWindow.webContents.send('browser:navState', {
    url: wc.getURL() || GOOGLE_MEET_HOME,
    title: wc.getTitle() || 'Google Meet',
    canGoBack: wc.navigationHistory.canGoBack(),
    canGoForward: wc.navigationHistory.canGoForward(),
    isLoading: wc.isLoading(),
  });
}

function ensureMeetView(): WebContentsView {
  if (meetView) return meetView;

  configureMeetSession();

  meetView = new WebContentsView({
    webPreferences: {
      partition: MEET_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  meetView.webContents.on('did-navigate', emitNavState);
  meetView.webContents.on('did-navigate-in-page', emitNavState);
  meetView.webContents.on('did-start-loading', emitNavState);
  meetView.webContents.on('did-stop-loading', emitNavState);
  meetView.webContents.on('page-title-updated', emitNavState);

  // Allow Google Sign-In / OAuth popups to share the exact same persistent Google session
  meetView.webContents.setWindowOpenHandler(({ url }) => {
    if (
      url.startsWith('https://accounts.google.com/') ||
      url.startsWith('https://meet.google.com/')
    ) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          webPreferences: {
            partition: MEET_PARTITION,
            contextIsolation: true,
            nodeIntegration: false,
          },
        },
      };
    }
    if (url.startsWith('https://') || url.startsWith('http://')) {
      meetView?.webContents.loadURL(url).catch(() => undefined);
    }
    return { action: 'deny' };
  });

  return meetView;
}

function createMainWindow(startUrl: string) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    show: !IS_SMOKE_TEST,
    title: 'AI Teaching Workspace',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Allow Firebase Google Sign-In popup inside main React app
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (
      url.startsWith('https://accounts.google.com/') ||
      url.includes('firebaseapp.com/__/auth')
    ) {
      return { action: 'allow' };
    }
    return { action: 'allow' };
  });

  mainWindow.loadURL(startUrl);

  mainWindow.on('closed', () => {
    mainWindow = null;
    meetView = null;
    isMeetMounted = false;
    meetInitialized = false;
  });
}

function registerIpcHandlers() {
  ipcMain.handle(
    'meet:mount',
    async (_event, payload: { bounds: Bounds; url?: string }) => {
      if (!mainWindow) return { ok: false, error: 'Main window not ready.' };
      const view = ensureMeetView();
      const targetUrl = payload.url || GOOGLE_MEET_HOME;

      if (!isMeetMounted) {
        mainWindow.contentView.addChildView(view);
        isMeetMounted = true;
      }

      view.setBounds(sanitizeBounds(payload.bounds));

      if (!meetInitialized || (payload.url && view.webContents.getURL() !== payload.url)) {
        meetInitialized = true;
        await view.webContents.loadURL(targetUrl).catch(() => undefined);
      }

      return { ok: true, url: view.webContents.getURL() };
    }
  );

  ipcMain.handle('meet:resize', (_event, bounds: Bounds) => {
    if (meetView && isMeetMounted) {
      meetView.setBounds(sanitizeBounds(bounds));
    }
    return { ok: true };
  });

  ipcMain.handle('meet:unmount', () => {
    if (mainWindow && meetView && isMeetMounted) {
      mainWindow.contentView.removeChildView(meetView);
      isMeetMounted = false;
    }
    return { ok: true };
  });

  ipcMain.handle('meet:reload', () => {
    if (meetView) {
      meetView.webContents.reload();
    }
    return { ok: true };
  });

  ipcMain.handle('meet:goBack', () => {
    if (meetView && meetView.webContents.navigationHistory.canGoBack()) {
      meetView.webContents.navigationHistory.goBack();
    }
    return { ok: true };
  });

  ipcMain.handle('meet:goForward', () => {
    if (meetView && meetView.webContents.navigationHistory.canGoForward()) {
      meetView.webContents.navigationHistory.goForward();
    }
    return { ok: true };
  });

  ipcMain.handle('meet:navigate', async (_event, rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return { ok: false, error: 'Empty URL.' };
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    if (!normalized.startsWith('https://') && !normalized.startsWith('http://')) {
      return { ok: false, error: 'Only http(s) URLs are permitted.' };
    }
    const view = ensureMeetView();
    meetInitialized = true;
    await view.webContents.loadURL(normalized).catch(() => undefined);
    emitNavState();
    return { ok: true, url: view.webContents.getURL() };
  });

  ipcMain.handle('meet:getState', () => {
    return {
      mounted: isMeetMounted,
      url: meetView?.webContents.getURL() || GOOGLE_MEET_HOME,
      title: meetView?.webContents.getTitle() || 'Google Meet',
      canGoBack: meetView?.webContents.navigationHistory.canGoBack() ?? false,
      canGoForward: meetView?.webContents.navigationHistory.canGoForward() ?? false,
      isLoading: meetView?.webContents.isLoading() ?? false,
    };
  });
}

async function runSmokeTest() {
  createMainWindow('about:blank');
  const view = ensureMeetView();
  mainWindow!.contentView.addChildView(view);
  view.setBounds({ x: 260, y: 56, width: 1180, height: 844 });
  await view.webContents.loadURL(GOOGLE_MEET_HOME);
  const loadedUrl = view.webContents.getURL();
  const title = view.webContents.getTitle();
  console.log(
    JSON.stringify({
      smokeTest: 'passed',
      loadedUrl,
      title,
      partition: MEET_PARTITION,
    })
  );
  app.quit();
}

app.whenReady().then(async () => {
  registerIpcHandlers();
  if (IS_SMOKE_TEST) {
    await runSmokeTest();
  } else {
    const startUrl = await resolveAppStartUrl();
    createMainWindow(startUrl);
  }
});

app.on('window-all-closed', () => {
  staticServer?.close();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
