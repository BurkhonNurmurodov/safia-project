// «Ilovalar»: an app's panel never sits over a tile, below the header or off
// the screen — components/launcher/peekSeat.js on the launcher's own grid
// (index.css: 960px wide, 3 / 5 / 7 columns, 144px tiles), every tile of 16
// apps, panels from one short column to the admin app's.
//   node frontend/tools/launcher/seat-check.mjs
import assert from "node:assert/strict";
import { seat, sideOf, PAD } from "../../src/components/launcher/peekSeat.js";

const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
const HEADER = 59, APPS = 16, TILE_H = 144;
// [vw, vh]: phones are left out — a finger never opens the panel.
const SCREENS = [[768, 1024], [1024, 768], [1280, 800], [1366, 768], [1440, 820], [1536, 864], [1920, 1080], [1024, 600]];
// [w, h] as measured on production 2026-12-23, and the one-column forms beside the grid.
const PANELS = [[196, 80], [214, 216], [384, 284], [572, 352], [196, 386], [1040, 420]];
const COLUMN_H = [80, 216, 520, 700, 386, 1900];

let seated = 0, hidden = 0;
for (const [vw, vh] of SCREENS) {
  const cols = vw >= 1024 ? 7 : 5, gap = vw >= 1024 ? 16 : 12;
  const width = Math.min(960, vw - 64), left = (vw - width) / 2;
  const rows = Math.ceil(APPS / cols), height = rows * TILE_H + (rows - 1) * gap;
  const top = Math.max(HEADER + 130, (vh - height) / 2);
  const grid = box(left, top, width, height);
  const tw = (width - (cols - 1) * gap) / cols;
  const tiles = [...Array(APPS)].map((_, i) => box(left + (i % cols) * (tw + gap), top + Math.floor(i / cols) * (TILE_H + gap), tw, TILE_H));
  const floor = HEADER + PAD;
  for (const tile of tiles) {
    PANELS.forEach(([w0, h0], k) => {
      const side = sideOf(tile, grid, vw);
      const w = side ? Math.min(Math.max(w0 > 264 ? 214 : w0, 196), side.room) : Math.min(w0, vw - 2 * PAD); // .app-peek max-width
      const h = side ? COLUMN_H[k] : h0;
      const s = seat(tile, grid, w, h, vw, vh, floor, side);
      if (!s) { hidden++; return; }
      seated++;
      const p = box(s.left, s.top, w, s.height);
      const at = `${vw}x${vh} panel ${w}x${h}`;
      for (const t of tiles) assert.ok(p.right <= t.left || p.left >= t.right || p.bottom <= t.top || p.top >= t.bottom, `${at} covers a tile`);
      assert.ok(p.top >= floor && p.bottom <= vh - PAD + 0.5, `${at} leaves the screen's height`);
      assert.ok(p.left >= PAD - 0.5 && p.right <= vw - PAD + 0.5, `${at} leaves the screen's width`);
    });
  }
}
console.log(`ok — ${seated} seats clear of every tile, ${hidden} with no room (hidden)`);
