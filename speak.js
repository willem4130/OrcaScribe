// ============================================================
// DropScribe — text-to-speech core
// Uses Microsoft Edge's free neural TTS (via `msedge-tts`).
// Free, online, no API key. Same engine used by Edge's Read Aloud.
// ============================================================

const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');

const DEFAULT_VOICE = 'en-US-AvaMultilingualNeural';

// Curated English voices — fast path, no network lookup.
// Full list: https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support
const VOICES = [
  { id: 'en-US-AvaMultilingualNeural',     label: 'Ava (US, Female) — warm, natural' },
  { id: 'en-US-AndrewMultilingualNeural',  label: 'Andrew (US, Male) — conversational' },
  { id: 'en-US-EmmaMultilingualNeural',    label: 'Emma (US, Female) — bright' },
  { id: 'en-US-BrianMultilingualNeural',   label: 'Brian (US, Male) — calm' },
  { id: 'en-US-AriaNeural',                label: 'Aria (US, Female)' },
  { id: 'en-US-JennyNeural',               label: 'Jenny (US, Female) — assistant' },
  { id: 'en-US-GuyNeural',                 label: 'Guy (US, Male)' },
  { id: 'en-US-MichelleNeural',            label: 'Michelle (US, Female)' },
  { id: 'en-US-ChristopherNeural',         label: 'Christopher (US, Male) — deep' },
  { id: 'en-GB-SoniaNeural',               label: 'Sonia (UK, Female)' },
  { id: 'en-GB-RyanNeural',                label: 'Ryan (UK, Male)' },
  { id: 'en-AU-NatashaNeural',             label: 'Natasha (AU, Female)' },
  { id: 'en-AU-WilliamNeural',             label: 'William (AU, Male)' },
];

/**
 * Strip Markdown syntax → plain prose for TTS.
 * Removes: #/##/### headers, **bold**, *italic*, `code`, ```code blocks```,
 * [link](url) → link text, ![alt](url) → dropped, bullets, numbered lists,
 * > blockquotes, --- rules, table pipes, HTML tags, YAML frontmatter,
 * reference-style links and footnotes. Preserves paragraph breaks.
 */
function stripMarkdown(md) {
  if (!md) return '';
  let s = String(md).replace(/\r/g, '');

  // 1. YAML frontmatter at the very top: --- ... ---
  s = s.replace(/^---\n[\s\S]*?\n---\n/, '');

  // 2. Replace backslash-escaped punctuation with a sentinel so later
  //    regex passes don't misinterpret "\*" as bold.
  s = s.replace(/\\([\\`*_{}\[\]()#+\-.!>|~])/g, '\u0000$1');

  // 3. Fenced code blocks ```...``` — keep inner content
  s = s.replace(/```[^\n]*\n([\s\S]*?)```/g, (_m, code) => code);

  // 4. Inline code `x` → x
  s = s.replace(/`([^`\n]+)`/g, '$1');

  // 5. Images ![alt](url) → drop entirely (don't read URL or alt)
  s = s.replace(/!\[[^\]]*]\([^)]*\)/g, '');

  // 6. Links [text](url) → text
  s = s.replace(/\[([^\]]+)]\([^)]*\)/g, '$1');

  // 7. Reference-style link defs:  [id]: http://...
  s = s.replace(/^[ \t]*\[[^\]]+]:[ \t]*\S+.*$/gm, '');

  // 8. Reference-style link refs: [text][id] → text
  s = s.replace(/\[([^\]]+)]\[[^\]]*]/g, '$1');

  // 9. Footnote refs [^1] and defs [^1]: ...
  s = s.replace(/\[\^[^\]]+](?::[^\n]*)?/g, '');

  // 10. ATX headers: leading #'s and trailing #'s. Use [ \t] to avoid eating newlines.
  s = s.replace(/^[ \t]{0,3}#{1,6}[ \t]+(.*?)[ \t]*#*[ \t]*$/gm, '$1');

  // 11. Horizontal rules on their own line (do BEFORE setext so --- rules don't
  //     get misread as underlines for a preceding line).
  s = s.replace(/^[ \t]*(?:-[ \t]*){3,}$/gm, '');
  s = s.replace(/^[ \t]*(?:\*[ \t]*){3,}$/gm, '');
  s = s.replace(/^[ \t]*(?:_[ \t]*){3,}$/gm, '');

  // 12. Setext headers: content line followed by === / --- (now safe)
  s = s.replace(/^(.+)\n=+[ \t]*$/gm, '$1');
  s = s.replace(/^(.+)\n-{3,}[ \t]*$/gm, '$1');

  // 13. Blockquotes: leading > (one or more)
  s = s.replace(/^[ \t]{0,3}>+[ \t]?/gm, '');

  // 14. List markers: -, *, + and 1. 2. etc.
  s = s.replace(/^[ \t]*[-*+][ \t]+/gm, '');
  s = s.replace(/^[ \t]*\d+\.[ \t]+/gm, '');

  // 15. Bold / italic / strikethrough — keep inner text
  s = s.replace(/\*\*\*([^*]+)\*\*\*/g, '$1');
  s = s.replace(/___([^_]+)___/g, '$1');
  s = s.replace(/\*\*([^*]+)\*\*/g, '$1');
  s = s.replace(/__([^_]+)__/g, '$1');
  s = s.replace(/(^|[^\w*])\*(?!\s)([^*\n]+?)\*(?!\w)/g, '$1$2');
  s = s.replace(/(^|[^\w_])_(?!\s)([^_\n]+?)_(?!\w)/g, '$1$2');
  s = s.replace(/~~([^~]+)~~/g, '$1');

  // 16. Table pipes → commas
  s = s.replace(/^[ \t]*\|?.*\|.*$/gm, (line) => {
    if (/^[ \t]*\|?[\s:|-]+\|?[ \t]*$/.test(line)) return '';
    return line
      .replace(/^[ \t]*\|[ \t]*/, '')
      .replace(/[ \t]*\|[ \t]*$/, '')
      .replace(/[ \t]*\|[ \t]*/g, ', ');
  });

  // 17. Raw HTML tags (keep inner text)
  s = s.replace(/<\/?[a-zA-Z][^>]*>/g, '');

  // 18. Restore escaped-punctuation sentinels, but then drop the punctuation
  //     character itself — we don't want TTS reading random punctuation either.
  s = s.replace(/\u0000([\\`*_{}\[\]()#+\-.!>|~])/g, (_m, ch) => {
    // Keep most punctuation natural for prosody; strip the pure markup chars.
    return '\\`*_#|~'.includes(ch) ? '' : ch;
  });

  // 19. Safety net — strip any stray markup characters still around.
  s = s.replace(/[`*_#|~]/g, '');
  // Stray lone brackets (already-stripped links/images)
  s = s.replace(/\[\s*]/g, '');

  // 20. Collapse whitespace
  s = s.replace(/\n{3,}/g, '\n\n');
  s = s.replace(/[ \t]{2,}/g, ' ');
  s = s.replace(/^[ \t]+|[ \t]+$/gm, '');

  return s.trim();
}

/**
 * Synthesize text → MP3 Buffer.
 * rateMultiplier: 1.0 = normal, 1.5 = 1.5×, 0.8 = 0.8×. Range ~0.5–2.0.
 * Markdown is stripped automatically before synthesis.
 */
async function synthesize(text, { voice = DEFAULT_VOICE, rateMultiplier = 1.0 } = {}) {
  text = stripMarkdown(text);
  if (!text || !text.trim()) throw new Error('Empty text');

  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

  const prosody = {};
  if (rateMultiplier && rateMultiplier !== 1.0) {
    prosody.rate = Number(rateMultiplier); // library accepts number directly
  }

  const { audioStream } = tts.toStream(text, prosody);
  const chunks = [];
  return new Promise((resolve, reject) => {
    audioStream.on('data', (c) => chunks.push(Buffer.from(c)));
    audioStream.on('end', () => {
      try { tts.close(); } catch {}
      resolve(Buffer.concat(chunks));
    });
    audioStream.on('error', (err) => {
      try { tts.close(); } catch {}
      reject(err);
    });
  });
}

module.exports = {
  DEFAULT_VOICE,
  VOICES,
  synthesize,
  stripMarkdown,
};
