// Replay the stream and dump every CHANGED viewport frame (snapshot after each
// pty write chunk), so the transient frame where the committed last line is
// erased is visible — not just the settled buffer.
//
//   npm i @xterm/headless
//   gunzip -k qwen.raw.gz qwen.timing.gz
//   node frames.mjs qwen.raw qwen.timing 36 91 frames.txt
//
// Then look at the transition around the prompt being typed:
//   grep -n '法人看好' frames.txt | tail   # last frame still showing the line
// The next changed frame drops it via a log-update erase sweep
// (ESC[5A then per-line ESC[2K / ESC[1B), without redrawing it.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const xterm = require('@xterm/headless');
const Terminal = xterm.Terminal || (xterm.default && xterm.default.Terminal) || xterm.default;

const [rawPath, timingPath, rowsA = '36', colsA = '91', outPath = 'frames.txt'] = process.argv.slice(2);
const rows = +rowsA, cols = +colsA;

const raw = readFileSync(rawPath);
const tlines = readFileSync(timingPath, 'utf8').split('\n').filter(Boolean);
const chunks = [];
let off = 0;
for (const line of tlines) {
  const p = line.trim().split(/\s+/);
  let n;
  if (/^[A-Za-z]/.test(p[0])) { if (p[0] !== 'O') continue; n = +p[2]; } else n = +p[1];
  if (!Number.isFinite(n) || n <= 0) continue;
  chunks.push(raw.subarray(off, off + n));
  off += n;
}
if (off < raw.length) chunks.push(raw.subarray(off));

const term = new Terminal({ cols, rows, scrollback: 5000, allowProposedApi: true });
const write = (d) => new Promise((res) => term.write(d, res));
const esc = (buf) =>
  Buffer.from(buf).toString('latin1')
    .replace(/\x1b/g, '\\e')
    .replace(/[\x00-\x08\x0b-\x1f]/g, (c) => '\\x' + c.charCodeAt(0).toString(16).padStart(2, '0'))
    .replace(/\n/g, '\\n');

const lines = [];
let prev = null;
for (let idx = 0; idx < chunks.length; idx++) {
  await write(chunks[idx]);
  const b = term.buffer.active, top = b.baseY, view = [];
  for (let i = 0; i < rows; i++) { const l = b.getLine(top + i); view.push(l ? l.translateToString(true) : ''); }
  const key = view.join('\n');
  if (key === prev) continue;
  prev = key;
  lines.push(`\n--- frame ${idx} ---`);
  lines.push('  chunk: ' + esc(chunks[idx]).slice(0, 500));
  for (const l of view) lines.push('  | ' + l);
}
writeFileSync(outPath, lines.join('\n'));
console.log(`replayed ${chunks.length} chunks -> ${outPath}`);
