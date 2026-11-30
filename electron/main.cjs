const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } = require('electron');

const APP_NAME = 'EPUB Reader';
const WINDOW_TITLE = 'EPUB 阅读器';
const APP_USER_MODEL_ID = 'com.moyun.epub-reader';

// Ensure stable userData path across runs (portable exe, unpacked exe, dev)
// so IndexedDB & localStorage persist reliably.
app.setName(APP_NAME);
if (process.platform === 'win32') {
  app.setAppUserModelId(APP_USER_MODEL_ID);
}

const customUserData = process.env.EPUB_READER_USER_DATA;
const stableUserDataPath = customUserData
  ? path.resolve(customUserData)
  : path.join(app.getPath('appData'), 'epub-reader');
fs.mkdirSync(stableUserDataPath, { recursive: true });
app.setPath('userData', stableUserDataPath);

/** @type {BrowserWindow | null} */
let mainWindow = null;
let rendererReady = false;
/** @type {string[]} */
const pendingEpubPaths = [];

function isExternalUrl(url) {
  return /^https?:\/\//i.test(url) || /^mailto:/i.test(url);
}

function resolveEpubPath(arg) {
  if (!arg || typeof arg !== 'string') return null;
  const trimmed = arg.trim();
  if (!trimmed || trimmed.startsWith('-')) return null;

  let candidate = trimmed;
  if (/^file:\/\//i.test(candidate)) {
    try {
      candidate = fileURLToPath(candidate);
    } catch {
      return null;
    }
  }

  if (!candidate.toLowerCase().endsWith('.epub')) return null;

  const resolved = path.resolve(candidate);
  try {
    const stat = fs.statSync(resolved);
    return stat.isFile() ? resolved : null;
  } catch {
    return null;
  }
}

function extractEpubPathsFromArgv(argv) {
  if (!Array.isArray(argv)) return [];
  const results = [];
  for (const arg of argv.slice(1)) {
    const valid = resolveEpubPath(arg);
    if (valid && !results.includes(valid)) {
      results.push(valid);
    }
  }
  return results;
}

function readEpubPayloads(filePaths) {
  const payloads = [];
  for (const filePath of filePaths) {
    try {
      const buf = fs.readFileSync(filePath);
      payloads.push({
        name: path.basename(filePath),
        data: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
      });
    } catch (err) {
      console.error(`[epub-reader] Failed to read EPUB file "${filePath}":`, err);
    }
  }
  return payloads;
}

function deliverOrQueueEpubPaths(filePaths) {
  if (!filePaths || filePaths.length === 0) return;
  if (rendererReady && mainWindow && !mainWindow.isDestroyed()) {
    const payloads = readEpubPayloads(filePaths);
    if (payloads.length > 0) {
      mainWindow.webContents.send('epub:open-files', payloads);
    }
  } else {
    for (const p of filePaths) {
      if (!pendingEpubPaths.includes(p)) {
        pendingEpubPaths.push(p);
      }
    }
  }
}

function getWindowIconPath() {
  const unpackedDir = __dirname.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(unpackedDir, '../build/icon.ico'),
          path.join(__dirname, '../build/icon.ico'),
          path.join(unpackedDir, '../build/icon.png'),
          path.join(__dirname, '../build/icon.png'),
        ]
      : [
          path.join(unpackedDir, '../build/icon.png'),
          path.join(__dirname, '../build/icon.png'),
        ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

async function promptOpenEpubFiles() {
  const targetWindow = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const result = await dialog.showOpenDialog(targetWindow, {
    title: '打开 EPUB 电子书',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'EPUB 电子书', extensions: ['epub'] },
      { name: '所有文件', extensions: ['*'] },
    ],
  });
  if (!result.canceled && result.filePaths.length > 0) {
    deliverOrQueueEpubPaths(result.filePaths);
  }
}

function setupApplicationMenu() {
  const template = [
    {
      label: '文件',
      submenu: [
        {
          label: '打开 EPUB 文件...',
          accelerator: 'CmdOrCtrl+O',
          click: () => {
            void promptOpenEpubFiles();
          },
        },
        { type: 'separator' },
        {
          label: '退出',
          accelerator: process.platform === 'darwin' ? 'Cmd+Q' : 'Alt+F4',
          role: 'quit',
        },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { label: '复制', role: 'copy' },
        { label: '粘贴', role: 'paste' },
        { label: '全选', role: 'selectAll' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { label: '重新加载', role: 'reload' },
        { label: '切换开发者工具', accelerator: 'F12', role: 'toggleDevTools' },
        { type: 'separator' },
        { label: '重置缩放', role: 'resetZoom' },
        { label: '放大', role: 'zoomIn' },
        { label: '缩小', role: 'zoomOut' },
        { type: 'separator' },
        { label: '切换全屏', role: 'togglefullscreen' },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function setupDownloadHandling() {
  session.defaultSession.on('will-download', (_event, item) => {
    const filename = item.getFilename() || 'epub-export.txt';
    const ext = path.extname(filename).toLowerCase();

    const autoDownloadDir = process.env.EPUB_READER_DOWNLOAD_DIR;
    if (autoDownloadDir) {
      const targetDir = path.resolve(autoDownloadDir);
      fs.mkdirSync(targetDir, { recursive: true });
      item.setSavePath(path.join(targetDir, filename));
      return;
    }

    const filters = [];
    if (ext === '.md') {
      filters.push({ name: 'Markdown 文件', extensions: ['md'] });
    } else if (ext === '.json') {
      filters.push({ name: 'JSON 文件', extensions: ['json'] });
    }
    filters.push({ name: '所有文件', extensions: ['*'] });

    item.setSaveDialogOptions({
      title: '导出笔记与书签',
      defaultPath: path.join(app.getPath('downloads'), filename),
      filters,
    });
  });
}

function createMainWindow() {
  rendererReady = false;
  const distIndexPath = path.join(__dirname, '../dist/index.html');
  const distIndexUrl = pathToFileURL(distIndexPath).href;
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  const devOrigin = devServerUrl ? new URL(devServerUrl).origin : null;

  const iconPath = getWindowIconPath();
  const win = new BrowserWindow({
    title: WINDOW_TITLE,
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#faf8f5',
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow = win;

  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) {
      win.show();
    }
  });

  win.on('page-title-updated', (event) => {
    event.preventDefault();
    win.setTitle(WINDOW_TITLE);
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
      rendererReady = false;
    }
  });

  // Open external links safely in the system browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Prevent unintended top-level navigation; route external links to browser and dropped .epub files to importer
  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (devOrigin && targetUrl.startsWith(devOrigin)) {
      return;
    }
    if (targetUrl === distIndexUrl || targetUrl.startsWith(`${distIndexUrl}#`)) {
      return;
    }

    event.preventDefault();
    if (isExternalUrl(targetUrl)) {
      void shell.openExternal(targetUrl);
      return;
    }

    const epubPath = resolveEpubPath(targetUrl);
    if (epubPath) {
      deliverOrQueueEpubPaths([epubPath]);
    }
  });

  if (devServerUrl) {
    void win.loadURL(devServerUrl);
  } else {
    void win.loadFile(distIndexPath);
  }

  return win;
}

// Single-instance handling (can be bypassed for isolated test runs via env var)
const allowMultiInstance =
  process.env.EPUB_READER_ALLOW_MULTI_INSTANCE === '1' || Boolean(customUserData);

const gotSingleInstanceLock = allowMultiInstance ? true : app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  // Capture any .epub file paths passed on initial command line
  deliverOrQueueEpubPaths(extractEpubPathsFromArgv(process.argv));

  app.on('second-instance', (_event, argv) => {
    const epubPaths = extractEpubPathsFromArgv(argv);
    if (epubPaths.length > 0) {
      deliverOrQueueEpubPaths(epubPaths);
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  // macOS file-open support (harmless on Windows)
  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    const valid = resolveEpubPath(filePath);
    if (valid) {
      deliverOrQueueEpubPaths([valid]);
    }
  });

  ipcMain.handle('epub:consume-pending-files', () => {
    rendererReady = true;
    const filesToDeliver = pendingEpubPaths.splice(0, pendingEpubPaths.length);
    return readEpubPayloads(filesToDeliver);
  });

  ipcMain.handle('epub:open-external', (_event, url) => {
    if (typeof url === 'string' && isExternalUrl(url)) {
      return shell.openExternal(url);
    }
    return undefined;
  });

  app.whenReady().then(() => {
    setupApplicationMenu();
    setupDownloadHandling();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
