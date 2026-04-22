// ============================================================
// DropScribe — Electron main process
// Drag-and-drop local transcription using Whisper via ONNX (Transformers.js).
// ============================================================

const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('node:path');
const fsp = require('node:fs/promises');
const { transcribeFile, buildMarkdown, MODEL_ID, getFfmpegDiagnostics } = require('./transcribe');
const { synthesize: ttsSynth, VOICES: TTS_VOICES, stripMarkdown } = require('./speak');

// ── Config ──────────────────────────────────────────────────
const MEDIA_EXTS = new Set([
  '.mp3', '.wav', '.m4a', '.flac', '.ogg', '.opus', '.aac', '.wma',
  '.mp4', '.mov', '.mkv', '.webm', '.avi', '.mpeg', '.mpg', '.3gp',
]);

// ── Settings persistence ────────────────────────────────────
// Stored in Electron's userData dir — roaming AppData on Windows,
// ~/Library/Application Support/OrcaScribe on macOS.
// Survives uninstall/reinstall of the app code since it's outside the repo.
function getSettingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

async function loadSettings() {
  try {
    const raw = await fsp.readFile(getSettingsPath(), 'utf8');
    return JSON.parse(raw);
  } catch {
    return {}; // no file yet or unreadable → defaults
  }
}

async function saveSettings(patch) {
  const current = await loadSettings();
  const merged = { ...current, ...patch };
  await fsp.mkdir(path.dirname(getSettingsPath()), { recursive: true });
  await fsp.writeFile(getSettingsPath(), JSON.stringify(merged, null, 2), 'utf8');
  return merged;
}

// ── Window ──────────────────────────────────────────────────
let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 720,
    height: 640,
    minWidth: 560,
    minHeight: 480,
    title: 'OrcaScribe',
    icon: path.join(__dirname, 'icon.ico'),
    backgroundColor: '#0f0f14',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.setMenuBarVisibility(false);
  // Absolute path so cwd changes can't break loading.
  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  // DevTools off by default (client-safe). Opt in with DROPSCRIBE_DEVTOOLS=1 when debugging.
  if (process.env.DROPSCRIBE_DEVTOOLS === '1') {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  // Log renderer console output to main-process stdout too.
  mainWindow.webContents.on('console-message', (_e, level, msg, line, source) => {
    console.log(`[renderer:${level}] ${msg} (${source}:${line})`);
  });
  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.error(`[did-fail-load] ${code} ${desc} — ${url}`);
  });
  mainWindow.webContents.on('preload-error', (_e, preloadPath, err) => {
    console.error(`[preload-error] ${preloadPath}:`, err);
  });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ── Helpers ─────────────────────────────────────────────────
function sendProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('progress', payload);
  }
}

async function collectMediaFiles(inputPath) {
  const stat = await fsp.stat(inputPath);
  if (stat.isFile()) {
    const ext = path.extname(inputPath).toLowerCase();
    return MEDIA_EXTS.has(ext) ? [inputPath] : [];
  }
  if (stat.isDirectory()) {
    const entries = await fsp.readdir(inputPath, { withFileTypes: true });
    const results = [];
    for (const entry of entries) {
      if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (MEDIA_EXTS.has(ext)) {
          results.push(path.join(inputPath, entry.name));
        }
      }
    }
    return results.sort();
  }
  return [];
}

async function resolveOutputDir(droppedPath) {
  const stat = await fsp.stat(droppedPath);
  const base = stat.isDirectory() ? droppedPath : path.dirname(droppedPath);
  const outDir = path.join(base, 'transcripts');
  await fsp.mkdir(outDir, { recursive: true });
  return outDir;
}

// ── IPC handlers ────────────────────────────────────────────
ipcMain.handle('transcribe', async (_evt, droppedPaths) => {
  const allFiles = [];
  const perDropOutDir = new Map();

  for (const dp of droppedPaths) {
    try {
      const files = await collectMediaFiles(dp);
      const outDir = await resolveOutputDir(dp);
      for (const f of files) allFiles.push({ input: f, outDir });
      perDropOutDir.set(dp, outDir);
    } catch (err) {
      sendProgress({ type: 'error', file: dp, message: String(err.message || err) });
    }
  }

  if (allFiles.length === 0) {
    sendProgress({ type: 'done', total: 0, succeeded: 0, failed: 0, outputDirs: [] });
    return { outputDirs: [] };
  }

  sendProgress({ type: 'batch-start', total: allFiles.length, model: MODEL_ID });
  sendProgress({ type: 'diagnostic', ...getFfmpegDiagnostics() });

  let succeeded = 0;
  let failed = 0;

  for (let i = 0; i < allFiles.length; i++) {
    const { input, outDir } = allFiles[i];
    const name = path.basename(input);
    const outPath = path.join(outDir, `${path.parse(input).name}.md`);

    sendProgress({
      type: 'file-start',
      index: i,
      total: allFiles.length,
      file: name,
      input,
    });

    try {
      const { text: transcript, durationSecs } = await transcribeFile(input, {
        onModelProgress: (p) => {
          if (p && p.status === 'progress' && typeof p.progress === 'number') {
            sendProgress({
              type: 'model-download',
              file: p.file || '',
              percent: Math.round(p.progress),
            });
          }
        },
      });
      const md = buildMarkdown({
        originalName: name,
        durationSecs,
        transcript,
      });
      await fsp.writeFile(outPath, md, 'utf8');
      succeeded++;
      sendProgress({
        type: 'file-done',
        index: i,
        total: allFiles.length,
        file: name,
        outPath,
      });
    } catch (err) {
      failed++;
      sendProgress({
        type: 'file-error',
        index: i,
        total: allFiles.length,
        file: name,
        message: String(err.message || err),
        code: err && err.code,
        syscall: err && err.syscall,
        errPath: err && err.path,
        stack: err && err.stack ? String(err.stack).split('\n').slice(0, 8).join(' | ') : null,
      });
    }
  }

  const outputDirs = [...new Set([...perDropOutDir.values()])];
  sendProgress({ type: 'done', total: allFiles.length, succeeded, failed, outputDirs });
  return { outputDirs, succeeded, failed, total: allFiles.length };
});

ipcMain.handle('reveal', async (_evt, targetPath) => {
  if (!targetPath) return;
  try { shell.showItemInFolder(targetPath); }
  catch { shell.openPath(path.dirname(targetPath)); }
});

ipcMain.handle('pick-files', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Pick audio/video files or a folder',
    properties: ['openFile', 'openDirectory', 'multiSelections'],
  });
  return res.canceled ? [] : res.filePaths;
});

// ── TTS handlers ────────────────────────────────────────────
ipcMain.handle('tts-voices', async () => TTS_VOICES);

ipcMain.handle('tts-synth', async (_evt, { text, opts }) => {
  const mp3 = await ttsSynth(text, opts || {});
  // Electron IPC serializes Buffer as Uint8Array-like; .buffer gives ArrayBuffer to renderer.
  return { bytes: mp3.buffer.slice(mp3.byteOffset, mp3.byteOffset + mp3.byteLength) };
});

ipcMain.handle('tts-save', async (_evt, { bytes, defaultName }) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Save audio',
    defaultPath: defaultName || 'speech.mp3',
    filters: [{ name: 'MP3 audio', extensions: ['mp3'] }],
  });
  if (res.canceled || !res.filePath) return null;
  await fsp.writeFile(res.filePath, Buffer.from(bytes));
  return res.filePath;
});

ipcMain.handle('get-version', async () => app.getVersion());
ipcMain.handle('settings-get', async () => loadSettings());
ipcMain.handle('settings-set', async (_evt, patch) => saveSettings(patch || {}));

ipcMain.handle('tts-read-text', async (_evt, filePath) => {
  const ext = path.extname(filePath).toLowerCase();
  if (!['.txt', '.md', '.markdown', '.text'].includes(ext)) {
    throw new Error(`Unsupported text file: ${ext}`);
  }
  const raw = await fsp.readFile(filePath, 'utf8');
  // Strip markdown for any .md / .markdown file; leave .txt / .text alone.
  const isMarkdown = ext === '.md' || ext === '.markdown';
  const content = isMarkdown ? stripMarkdown(raw) : raw;
  const MAX = 50_000;
  return content.length > MAX ? content.slice(0, MAX) : content;
});
