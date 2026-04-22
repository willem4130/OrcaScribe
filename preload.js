// ============================================================
// DropScribe — preload bridge
// ============================================================
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('dropscribe', {
  // ── Shared ─────────────────────────────────────────────
  getVersion: () => ipcRenderer.invoke('get-version'),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  reveal: (targetPath) => ipcRenderer.invoke('reveal', targetPath),

  // ── Persistent settings (JSON in userData dir) ─────────
  settings: {
    get: () => ipcRenderer.invoke('settings-get'),
    set: (patch) => ipcRenderer.invoke('settings-set', patch),
  },

  // ── STT (speech → text) ────────────────────────────────
  transcribe: (paths) => ipcRenderer.invoke('transcribe', paths),
  pickFiles: () => ipcRenderer.invoke('pick-files'),
  onProgress: (handler) => {
    const listener = (_evt, payload) => handler(payload);
    ipcRenderer.on('progress', listener);
    return () => ipcRenderer.removeListener('progress', listener);
  },

  // ── TTS (text → speech) ────────────────────────────────
  tts: {
    /** List available curated voices. */
    voices: () => ipcRenderer.invoke('tts-voices'),
    /** Synthesize text → returns { bytes: ArrayBuffer } (MP3). */
    synth: (text, opts) => ipcRenderer.invoke('tts-synth', { text, opts }),
    /** Save MP3 bytes to disk via a system save dialog. Returns saved path or null. */
    save: (bytes, defaultName) =>
      ipcRenderer.invoke('tts-save', { bytes, defaultName }),
    /** Read a .txt / .md file for the TTS input box. */
    readTextFile: (filePath) => ipcRenderer.invoke('tts-read-text', filePath),
  },
});
