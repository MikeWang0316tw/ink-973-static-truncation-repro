# Ink `<Static>` truncation — deterministic replay (vadimdemedes/ink#973)

A real capture of an Ink CLI ([qwen-code](https://github.com/QwenLM/qwen-code),
ink 7.0.3) where the **last line of a committed reply is dropped**. Unlike a
hand-written minimal repro, replaying *this* raw pty byte stream through
`@xterm/headless` reproduces the loss **deterministically** — the dropped line is
absent from the final reconstructed buffer, so it is committed into the byte
stream, not merely a screen-render transient.

## Capture environment

- Terminal: **GNOME Terminal 3.52.0 (GNOME 46), Ubuntu 24.04**
- Size at capture: **36 rows × 91 cols** (confirmed by `stty size`; the wrap point
  in the replay matches the real screen exactly at this width)
- ink **7.0.3**
- Captured with: `script -q -c qwen --log-out qwen.raw --log-timing qwen.timing`

## Reproduce

```sh
npm i @xterm/headless
gunzip -k qwen.raw.gz qwen.timing.gz

# 1) Final full buffer (scrollback + viewport). The last reply bullet
#    "- 法人看好 Q2 獲利看旺" is GONE:
node replay.mjs qwen.raw qwen.timing 36 91 final.txt
grep -n '法人看好' final.txt        # -> no match (dropped)
grep -n '貨櫃三雄' final.txt        # -> present (the line it was below)

# 2) Per-frame snapshots. The line is present while streaming, then erased:
node frames.mjs qwen.raw qwen.timing 36 91 frames.txt
grep -n '法人看好' frames.txt | tail -1   # last frame still showing it
```

## What happens (frames around the drop)

The reply has finished and is committed to `<Static>`. The bug fires the moment
the **live region updates** — here, the user starts typing the next prompt into
the input box.

Frame N — last bullet present, input box empty:

```
 - 中國外貿企業反映「每周都收到調價通知」
 - 貨櫃三雄 5 月營收雙位數成長（長榮 +31%、陽明 +22%、萬海 +23%）
 - 法人看好 Q2 獲利看旺                <-- committed last line
─────────────── Search ... via searxng-mcp ──
> （empty input）
```

Frame N+1 — user has typed into the box; the last bullet is **erased and not
redrawn**:

```
 - 中國外貿企業反映「每周都收到調價通知」
 - 貨櫃三雄 5 月營收雙位數成長（長榮 +31%、陽明 +22%、萬海 +23%）
                                        <-- "法人看好 Q2 獲利看旺" gone
─────────────── Search ... via searxng-mcp ──
> 長榮陽明萬海 Q2 獲利預估
```

The chunk that drops it is a `log-update` redraw of the live region:

```
ESC[5A  ESC[2K ESC[1B  ESC[2K ESC[1B  ESC[2K ESC[1B  ESC[2K ESC[1B  ESC[2K ...
```

i.e. cursor **up 5**, then erase-line / down-one repeated. The erase sweep reaches
one row higher than the live region — into the last committed `<Static>` row — and
Ink does not repaint that committed row, so it is lost. The committed reply is
taller than the viewport, so the static commit had scrolled the terminal and the
cursor accounting for the live-region redraw is off by the scrolled amount.

## Files

- `qwen.raw.gz` / `qwen.timing.gz` — the captured pty byte stream + `script` timing
- `replay.mjs` — replay → final full buffer
- `frames.mjs` — replay → per-frame viewport snapshots with the chunk bytes
