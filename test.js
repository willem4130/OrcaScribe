// ============================================================
// DropScribe — headless end-to-end test
// Runs transcribe.js against a real audio sample, validates output.
// Exits 0 on success, non-zero on failure.
// ============================================================

const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const { transcribeFile, buildMarkdown } = require('./transcribe');

// Use a well-known public JFK sample (whisper.cpp's canonical test clip).
// Local cache so re-runs are offline.
const SAMPLE_URL =
  'https://github.com/ggerganov/whisper.cpp/raw/master/samples/jfk.wav';
const SAMPLE_PATH = path.join(__dirname, 'test-fixtures', 'jfk.wav');

function download(url, dest) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const out = fs.createWriteStream(dest);
    const onErr = (err) => { out.close(); fs.promises.unlink(dest).catch(() => {}); reject(err); };
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return download(res.headers.location, dest).then(resolve, reject);
      }
      if (res.statusCode !== 200) return onErr(new Error(`HTTP ${res.statusCode}`));
      res.pipe(out);
      out.on('finish', () => out.close(resolve));
      res.on('error', onErr);
    }).on('error', onErr);
  });
}

async function ensureSample() {
  if (fs.existsSync(SAMPLE_PATH) && fs.statSync(SAMPLE_PATH).size > 1000) {
    console.log('[test] using cached sample:', SAMPLE_PATH);
    return;
  }
  console.log('[test] downloading sample:', SAMPLE_URL);
  await download(SAMPLE_URL, SAMPLE_PATH);
  console.log('[test] saved:', SAMPLE_PATH, `(${fs.statSync(SAMPLE_PATH).size} bytes)`);
}

async function main() {
  await ensureSample();

  console.log('[test] transcribing — first run downloads Whisper model (~240 MB)...');
  let lastPct = -1;
  const t0 = Date.now();
  const { text, durationSecs } = await transcribeFile(SAMPLE_PATH, {
    onModelProgress: (p) => {
      if (p && p.status === 'progress' && typeof p.progress === 'number') {
        const pct = Math.floor(p.progress / 5) * 5;
        if (pct !== lastPct) {
          lastPct = pct;
          console.log(`[test]   model download: ${pct}% (${p.file || ''})`);
        }
      }
    },
  });
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);

  console.log(`\n[test] ✓ transcribed in ${elapsed}s (duration: ${durationSecs}s)`);
  console.log('[test] ── transcript ──────────────────────');
  console.log(text);
  console.log('[test] ────────────────────────────────────');

  // Expected: "And so, my fellow Americans, ask not what your country can do for you — ask what you can do for your country."
  const normalized = text.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ');
  const expected = ['fellow americans', 'ask not', 'country'];
  const missing = expected.filter((p) => !normalized.includes(p));
  if (missing.length) throw new Error(`Expected phrases missing: ${missing.join(', ')}`);
  console.log('[test] ✓ expected phrases present');

  // Validate buildMarkdown
  const md = buildMarkdown({
    originalName: 'jfk.wav',
    durationSecs,
    transcript: text,
  });
  const required = ['# jfk.wav', '**Duration:**', '**Model:**', '---'];
  const mdMissing = required.filter((f) => !md.includes(f));
  if (mdMissing.length) throw new Error(`Markdown missing: ${mdMissing.join(', ')}`);
  console.log('[test] ✓ markdown format valid');

  console.log('\n[test] ALL GOOD');
}

main().catch((err) => {
  console.error('[test] FAILED:', err.message);
  if (err.stack) console.error(err.stack);
  process.exit(1);
});
