// ============================================================
// DropScribe — stripMarkdown test
// Validates the cleaner against representative markdown.
// ============================================================

const { stripMarkdown } = require('./speak');

const INPUT = `---
title: Demo doc
author: Taylor
---

# Main Heading

## Section One

This is a paragraph with **bold**, *italic*, ~~struck~~, and \`inline code\`
plus a [link](https://example.com) and an ![image](cat.png).

### Sub-bullets

- First item
- Second item with **emphasis**
- Third [link item][ref]

1. Numbered one
2. Numbered two

> This is a blockquote.
> Second line of the quote.

---

\`\`\`python
# this is code
print("hello")
\`\`\`

| Name | Age | City |
| ---- | --- | ---- |
| Ava  | 30  | NYC  |
| Ryan | 25  | LA   |

Some \\*escaped\\* punctuation and <em>HTML</em> tags.

[ref]: https://example.org
`;

const out = stripMarkdown(INPUT);
console.log('── cleaned output ───────────────────────────');
console.log(out);
console.log('─────────────────────────────────────────────\n');

const mustNotContain = [
  '#',        // any header mark
  '**',
  '~~',
  '```',
  '`',
  '[',
  ']',
  '(https',
  '---',
  '> ',
  '<em>',
  '\\',
];
const mustContain = [
  'Main Heading',
  'Section One',
  'bold',
  'italic',
  'struck',
  'inline code',
  'link',
  'First item',
  'Second item with emphasis',
  'blockquote',
  'Ava',
  'NYC',
  'escaped',
  'HTML',
];

let failed = 0;
for (const bad of mustNotContain) {
  if (out.includes(bad)) { console.error(`FAIL: output still contains "${bad}"`); failed++; }
}
for (const good of mustContain) {
  if (!out.includes(good)) { console.error(`FAIL: output missing "${good}"`); failed++; }
}

// Image alt text shouldn't leak
if (out.includes('image') && out.includes('cat.png')) {
  console.error('FAIL: image url leaked');
  failed++;
}
// Frontmatter should be gone
if (out.includes('title: Demo doc') || out.includes('author: Taylor')) {
  console.error('FAIL: frontmatter leaked');
  failed++;
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log('✓ all strip checks passed');
