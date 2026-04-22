// ============================================================
// DropScribe — transcription core
// Uses @huggingface/transformers (ONNX) for local Whisper inference.
// No native compilation. First run downloads the model (~240 MB).
// ============================================================

const path = require('node:path');
const fsp = require('node:fs/promises');
const { spawn } = require('node:child_process');
// ffmpeg-static returns a path inside app.asar when packaged, but binaries
// can't execute from inside asar — redirect to the unpacked sibling folder.
// We match on the path SEGMENT so .asar.unpacked itself isn't mangled,
// and handle both forward- and back-slash variants.
function resolveFfmpegPath(rawPath) {
  if (!rawPath) return rawPath;
  // Already pointing at unpacked? leave alone.
  if (rawPath.includes('app.asar.unpacked')) return rawPath;
  // Replace the asar segment with the unpacked sibling (Windows + POSIX).
  return rawPath
    .replace(/([\\/])app\.asar([\\/])/, '$1app.asar.unpacked$2');
}
const ffmpegPathRaw = require('ffmpeg-static');
const ffmpegPath = resolveFfmpegPath(ffmpegPathRaw);
console.log('[transcribe] ffmpeg raw :', ffmpegPathRaw);
console.log('[transcribe] ffmpeg used:', ffmpegPath);
try {
  require('node:fs').accessSync(ffmpegPath);
  console.log('[transcribe] ffmpeg exists: YES');
} catch (e) {
  console.log('[transcribe] ffmpeg exists: NO —', e.code || e.message);
}

// ── Config ───────────────────────────────────────────────
// whisper-medium.en: materially better accuracy than small.en for natural
// speech, dictation, and anything with background noise. ~380 MB q8 download,
// CPU inference ~1-2x realtime on modern laptops.
const MODEL_ID = 'Xenova/whisper-medium.en';
const SAMPLE_RATE = 16000;
const CHUNK_LENGTH_S = 30; // Whisper's native window
const STRIDE_LENGTH_S = 5; // overlap between chunks — keeps words near boundaries

// ── Cached pipeline (expensive to init) ──────────────────
let _pipelinePromise = null;
async function getPipeline(onProgress) {
  if (_pipelinePromise) return _pipelinePromise;
  _pipelinePromise = (async () => {
    const tf = await import('@huggingface/transformers');
    // Transformers.js defaults its cache to node_modules/@huggingface/transformers/.cache/
    // which inside a packaged Electron asar is NOT writable (asar is a single file,
    // mkdir fails with ENOTDIR). Redirect the cache to Electron's per-user data dir.
    try {
      const { app } = require('electron');
      const cacheDir = path.join(app.getPath('userData'), 'models');
      await fsp.mkdir(cacheDir, { recursive: true });
      tf.env.cacheDir = cacheDir;
      // Defense-in-depth: also disable any accidental attempt to write under the
      // module's own folder by forcing remote-only + allow-local-models false off.
      tf.env.allowLocalModels = false;
      console.log('[transcribe] transformers cacheDir =', cacheDir);
    } catch (e) {
      console.warn('[transcribe] failed to set cacheDir:', e);
    }
    return tf.pipeline('automatic-speech-recognition', MODEL_ID, {
      progress_callback: onProgress,
      // CPU by default; keep it portable.
      dtype: 'q8',
    });
  })();
  return _pipelinePromise;
}

/** Decode any media file → Float32Array of 16 kHz mono PCM. */
function decodeToPcm(inputPath) {
  return new Promise((resolve, reject) => {
    const args = [
      '-v', 'error',
      '-i', inputPath,
      '-f', 'f32le',     // 32-bit float raw PCM (native for ML)
      '-acodec', 'pcm_f32le',
      '-ac', '1',        // mono
      '-ar', String(SAMPLE_RATE),
      'pipe:1',
    ];
    const proc = spawn(ffmpegPath, args, { windowsHide: true, cwd: require('node:os').tmpdir() });
    const chunks = [];
    let stderr = '';
    proc.stdout.on('data', (c) => chunks.push(c));
    proc.stderr.on('data', (c) => { stderr += c.toString(); });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code !== 0) {
        return reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-400)}`));
      }
      const buf = Buffer.concat(chunks);
      // Float32Array view over the raw bytes — must be aligned.
      const aligned = new Uint8Array(buf.byteLength);
      aligned.set(buf);
      const samples = new Float32Array(
        aligned.buffer, aligned.byteOffset, aligned.byteLength / 4
      );
      resolve(samples);
    });
  });
}

/** Get media duration (seconds) via ffmpeg stderr parse. Null if unknown. */
function getDurationSeconds(inputPath) {
  return new Promise((resolve) => {
    const proc = spawn(ffmpegPath, ['-i', inputPath], { windowsHide: true, cwd: require('node:os').tmpdir() });
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('close', () => {
      const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+)\.(\d+)/);
      if (!m) return resolve(null);
      resolve(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
    });
    proc.on('error', () => resolve(null));
  });
}

function formatDuration(secs) {
  if (secs == null) return 'unknown';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

/** Transcribe a single media file. Returns { text, durationSecs }. */
async function transcribeFile(inputPath, { onModelProgress } = {}) {
  const [pcm, durationSecs] = await Promise.all([
    decodeToPcm(inputPath),
    getDurationSeconds(inputPath),
  ]);
  const transcriber = await getPipeline(onModelProgress);
  // English-only Whisper models (the `.en` variants) reject language/task params —
  // they're implicit. Multilingual variants would need language:'english',task:'transcribe'.
  // Decoding params tuned for dictation/meeting quality WITHOUT beam search:
  // beam search on CPU with the medium model can stall for minutes per chunk.
  //  - no_repeat_ngram_size prevents Whisper's known stuck-loop hallucinations
  //  - condition_on_previous_text=false stops error cascades across chunks
  const result = await transcriber(pcm, {
    chunk_length_s: CHUNK_LENGTH_S,
    stride_length_s: STRIDE_LENGTH_S,
    return_timestamps: false,
    no_repeat_ngram_size: 3,
    condition_on_previous_text: false,
  });
  const text = (result && result.text ? result.text : '').trim();
  return { text, durationSecs };
}

function buildMarkdown({ originalName, durationSecs, transcript }) {
  return [
    `# ${originalName}`,
    '',
    transcript,
    '',
  ].join('\n');
}

function getFfmpegDiagnostics() {
  let exists = false;
  let accessErr = null;
  try { require('node:fs').accessSync(ffmpegPath); exists = true; }
  catch (e) { accessErr = e.code || e.message; }
  return { raw: ffmpegPathRaw, used: ffmpegPath, exists, accessErr };
}

module.exports = {
  MODEL_ID,
  transcribeFile,
  buildMarkdown,
  formatDuration,
  getDurationSeconds,
  getFfmpegDiagnostics,
};
