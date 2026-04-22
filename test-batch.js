// ============================================================
// DropScribe — batch-folder integration test
// Simulates dropping a folder with multiple media files.
// Validates: collection logic, per-file .md output, `transcripts/` subfolder.
// ============================================================

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { transcribeFile, buildMarkdown } = require('./transcribe');

const SAMPLE = path.join(__dirname, 'test-fixtures', 'jfk.wav');
const MEDIA_EXTS = new Set(['.wav', '.mp3', '.m4a', '.mp4']);

async function collectMediaFiles(dir) {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && MEDIA_EXTS.has(path.extname(e.name).toLowerCase()))
    .map((e) => path.join(dir, e.name))
    .sort();
}

async function main() {
  if (!fs.existsSync(SAMPLE)) {
    throw new Error('Run `node test.js` first to cache the JFK sample.');
  }

  // Build a throwaway folder with 3 copies (different names) + a junk file.
  const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'dropscribe-batch-'));
  console.log('[batch] workdir:', workDir);

  const names = ['speech-01.wav', 'speech-02.wav', 'speech-03.wav'];
  for (const n of names) {
    await fsp.copyFile(SAMPLE, path.join(workDir, n));
  }
  await fsp.writeFile(path.join(workDir, 'readme.txt'), 'ignore me');

  // Simulate the main.js flow:
  const files = await collectMediaFiles(workDir);
  if (files.length !== 3) throw new Error(`Expected 3 media files, got ${files.length}`);
  console.log('[batch] ✓ collected 3 media files (ignored non-media)');

  const outDir = path.join(workDir, 'transcripts');
  await fsp.mkdir(outDir, { recursive: true });

  let ok = 0;
  for (const input of files) {
    const name = path.basename(input);
    const outPath = path.join(outDir, `${path.parse(input).name}.md`);
    console.log(`[batch] transcribing ${name}...`);
    const t0 = Date.now();
    const { text, durationSecs } = await transcribeFile(input);
    const md = buildMarkdown({ originalName: name, durationSecs, transcript: text });
    await fsp.writeFile(outPath, md, 'utf8');
    console.log(`[batch]   → ${path.basename(outPath)} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    ok++;
  }

  // Validate outputs
  const outEntries = await fsp.readdir(outDir);
  if (outEntries.length !== 3) throw new Error(`Expected 3 .md, got ${outEntries.length}`);
  for (const n of names) {
    const mdName = n.replace(/\.wav$/, '.md');
    const p = path.join(outDir, mdName);
    if (!fs.existsSync(p)) throw new Error(`Missing: ${p}`);
    const body = await fsp.readFile(p, 'utf8');
    if (!body.includes('fellow Americans')) throw new Error(`${mdName} missing transcript`);
    if (!body.includes(`# ${n}`)) throw new Error(`${mdName} missing header`);
  }
  console.log(`[batch] ✓ all ${ok} .md files written with valid content`);

  // Cleanup
  await fsp.rm(workDir, { recursive: true, force: true });
  console.log('[batch] ✓ cleanup complete');
  console.log('\n[batch] ALL GOOD');
}

main().catch((err) => {
  console.error('[batch] FAILED:', err.message);
  if (err.stack) console.error(err.stack);
  process.exit(1);
});
