// Replay a captured pty byte stream through @xterm/headless and dump the ENTIRE
// terminal buffer (scrollback + viewport) at the end. Demonstrates that a reply
// line present during streaming is DETERMINISTICALLY ABSENT from the final
// reconstructed buffer — i.e. the truncation is committed into the byte stream,
// not merely a screen-render transient.
//
//   npm i @xterm/headless
//   gunzip -k qwen.raw.gz qwen.timing.gz
//   node replay.mjs qwen.raw qwen.timing 36 91 final.txt
//   grep -n '法人看好' final.txt   # -> ABSENT (the dropped last line)
//
// The viewport size MUST match the terminal at capture time: 36 rows x 91 cols.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const xterm = require('@xterm/headless');
const Terminal = xterm.Terminal || (xterm.default && xterm.default.Terminal) || xterm.default;

const [rawPath, timingPath, rowsA = '36', colsA = '91', outPath = 'final.txt'] = process.argv.slice(2);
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

const term = new Terminal({ cols, rows, scrollback: 100000, allowProposedApi: true });
const write = (d) => new Promise((res) => term.write(d, res));
for (const c of chunks) await write(c);

const b = term.buffer.active;
const out = [];
for (let i = 0; i < b.length; i++) {
  const ln = b.getLine(i);
  out.push(String(i).padStart(6) + ' | ' + (ln ? ln.translateToString(true) : ''));
}
writeFileSync(outPath, out.join('\n'));
console.log(`final buffer: ${b.length} lines -> ${outPath} (${rows}x${cols}, ${chunks.length} chunks)`);
