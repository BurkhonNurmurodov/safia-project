/**
 * Where an app's panel («Ilovalar», AppPeek.jsx) sits: NEVER over a tile
 * (2026-12-23, the operator: «the hover menu is blocking the app I want to
 * open … make sure nothing blocks the app icons»). The grid's box holds every
 * tile, so the panel is seated outside it:
 *
 *   – BESIDE the grid when the screen leaves a margin wide enough for one
 *     column (`COLUMN`): the side nearer the tile, the panel laid as one
 *     column at up to the screen's height, centred on the tile;
 *   – else in the band BELOW or ABOVE the grid — the nearer one that holds
 *     it, else the taller (from `BAND` up), the panel scrolling inside —
 *     centred on the tile;
 *   – null when no margin is left: the panel stays hidden, the tile still
 *     opens its app.
 *
 * Never over the header (`floor`). Rects are DOMRect-like
 * ({ left, top, right, bottom, width, height }); pure, so
 * tools/launcher/seat-check.mjs asserts it.
 */
export const PAD = 8;      // kept clear of the screen's edges
export const GAP = 12;     // between the grid and the panel
export const COLUMN = 196; // one column of screens: 184px + the panel's padding
export const BAND = 96;    // the least band worth scrolling in: a caption and two screens

const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));

/** The side margin the panel takes, or null when neither holds a column. */
export function sideOf(tile, grid, vw) {
  const rooms = { left: grid.left - GAP - PAD, right: vw - PAD - (grid.right + GAP) };
  const near = tile.left + tile.width / 2 < grid.left + grid.width / 2 ? "left" : "right";
  for (const side of [near, near === "left" ? "right" : "left"]) {
    if (rooms[side] >= COLUMN) return { side, room: rooms[side] };
  }
  return null;
}

/**
 * The panel's seat for its measured size `w` × `h` (as laid for `side`, when
 * there is one): { left, top, height, up, origin } — `height` < h means it
 * scrolls — or null.
 */
export function seat(tile, grid, w, h, vw, vh, floor, side) {
  const cx = tile.left + tile.width / 2;
  const cy = tile.top + tile.height / 2;
  if (side) {
    const height = Math.min(h, vh - PAD - floor);
    const left = side.side === "left" ? grid.left - GAP - w : grid.right + GAP;
    const top = clamp(cy - height / 2, floor, vh - PAD - height);
    return { left, top, height, up: false, origin: `${side.side === "left" ? "100%" : "0"} ${cy - top}px` };
  }
  const bands = [
    { up: false, room: vh - PAD - (grid.bottom + GAP), dist: grid.bottom - tile.bottom },
    { up: true, room: grid.top - GAP - floor, dist: tile.top - grid.top },
  ].sort((a, b) => a.dist - b.dist);
  const band = bands.find((b) => b.room >= h)
    || bands.filter((b) => b.room >= BAND).sort((a, b) => b.room - a.room)[0];
  if (!band) return null;
  const height = Math.min(h, band.room);
  const left = clamp(cx - w / 2, PAD, vw - w - PAD);
  const top = band.up ? grid.top - GAP - height : grid.bottom + GAP;
  return { left, top, height, up: band.up, origin: `${cx - left}px ${band.up ? "100%" : "0"}` };
}
