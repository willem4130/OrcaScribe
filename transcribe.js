// ============================================================
// DropScribe — transcription core
// Uses @huggingface/transformers (ONNX) for local Whisper inference.
// No native compilation. First run downloads the model (~240 MB).
// ============================================================

const path = require('node:path');
const fsp = require('node:fs/promises');
const { spawn } = require('node:child_process');
const ffmpegPath = require('ffmpeg-static');

// ── Config ───────────────────────────────────────────────
const MODEL_ID = 'Xenova/whisper-small.en';
const SAMPLE_RATE = 16000;
const CHUNK_LENGTH_S = 30; // Whisper's native window

// ── Cached pipeline (expensive to init) ──────────────────
let _pipelinePromise = null;
async function getPipeline(onProgress) {
  if (_pipelinePromise) return _pipelinePromise;
  _pipelinePromise = (async () => {
    const tf = await import('@huggingface/transformers');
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
    const proc = spawn(ffmpegPath, args, { windowsHide: true });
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
    const proc = spawn(ffmpegPath, ['-i', inputPath], { windowsHide: true });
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
  const result = await transcriber(pcm, {
    chunk_length_s: CHUNK_LENGTH_S,
    stride_length_s: 5,
    return_timestamps: false,
  });
  const text = (result && result.text ? result.text : '').trim();
  return { text, durationSecs };
}

function buildMarkdown({ originalName, durationSecs, transcript }) {
  const today = new Date().toISOString().slice(0, 10);
  return [
    `# ${originalName}`,
    '',
    `- **Duration:** ${formatDuration(durationSecs)}`,
    `- **Transcribed:** ${today}`,
    `- **Model:** ${MODEL_ID}`,
    '',
    '---',
    '',
    transcript,
    '',
  ].join('\n');
}

module.exports = {
  MODEL_ID,
  transcribeFile,
  buildMarkdown,
  formatDuration,
  getDurationSeconds,
};
