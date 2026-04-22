// ============================================================
// DropScribe — TTS smoke test
// Synthesizes a short phrase and verifies the MP3 output.
// ============================================================

const fs = require('node:fs');
const path = require('node:path');
const { synthesize, DEFAULT_VOICE } = require('./speak');

async function main() {
  const text = 'The quick brown fox jumps over the lazy dog.';
  console.log('[tts] voice:', DEFAULT_VOICE);
  console.log('[tts] text :', text);

  const t0 = Date.now();
  const mp3 = await synthesize(text);
  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);

  // MP3 starts with "ID3" (0x49 0x44 0x33) or MPEG sync 0xFFE/0xFFF
  const first3 = mp3.slice(0, 3).toString('ascii');
  const sync   = (mp3[0] << 8) | mp3[1];
  const looksLikeMp3 = first3 === 'ID3' || (mp3[0] === 0xff && (mp3[1] & 0xe0) === 0xe0);

  const outDir = path.join(__dirname, 'test-fixtures');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'tts-smoke.mp3');
  fs.writeFileSync(outPath, mp3);

  console.log(`[tts] ✓ got ${mp3.length} bytes in ${elapsed}s`);
  console.log(`[tts] ✓ header check: ${looksLikeMp3 ? 'valid MP3' : 'UNKNOWN (' + first3 + ')'}`);
  console.log(`[tts] ✓ saved: ${outPath}`);

  if (!looksLikeMp3) throw new Error('Output does not look like an MP3');
  if (mp3.length < 1000) throw new Error('Output suspiciously small');

  console.log('\n[tts] ALL GOOD');
}

main().catch((err) => {
  console.error('[tts] FAILED:', err.message);
  if (err.stack) console.error(err.stack);
  process.exit(1);
});
