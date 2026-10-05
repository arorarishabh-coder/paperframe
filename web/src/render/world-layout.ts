/**
 * World Clock geometry, shared by the page (render/pages/world.tsx) and the sync manifest (the clock
 * overlays the frame redraws every minute, one per place, each in its own time zone). One source of
 * truth, so the frame's digits land exactly where the page leaves room for them.
 */
export const WORLD_MAX = 6;
const PAD_X = 36;
const TOP = 100; // below the header rule
const BOTTOM = 458;
// Literata medium digits sit on a baseline at this fraction of the font size below the text top
// (lineHeight 1). Measured from the renderer (scripts/check-world.ts); re-measure if fonts change.
export const BASELINE_RATIO = 0.95;
const INK_TOP_RATIO = 0.15; // digits' ink starts ~0.2 below the text top

export type WorldCell = {
  x: number;
  y: number;
  w: number;
  h: number;
  size: number; // time font size
  timeTop: number;
  baseline: number;
  ampmSize: number;
};

export function worldGrid(n: number): { cols: number; rows: number } {
  const cols = n <= 1 ? 1 : n <= 2 ? 2 : n <= 4 ? 2 : 3;
  return { cols, rows: Math.max(1, Math.ceil(n / cols)) };
}

export function worldLayout(n: number, width = 800): WorldCell[] {
  const count = Math.max(1, Math.min(WORLD_MAX, n));
  const { cols, rows } = worldGrid(count);
  const w = (width - PAD_X * 2) / cols;
  const h = (BOTTOM - TOP) / rows;
  const size = rows === 1 ? (cols === 1 ? 120 : 92) : cols === 2 ? 64 : 54;
  const ampmSize = Math.max(17, Math.round(size * 0.24));
  const cells: WorldCell[] = [];
  for (let i = 0; i < count; i++) {
    const x = PAD_X + (i % cols) * w;
    const y = TOP + Math.floor(i / cols) * h;
    // Label (22 px) · time · date + offset (~46 px), centred vertically in the cell.
    const block = 22 + 8 + size + 10 + 46;
    const top = y + Math.max(8, (h - block) / 2);
    const timeTop = Math.round(top + 30);
    cells.push({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), size, timeTop, baseline: Math.round(timeTop + size * BASELINE_RATIO), ampmSize });
  }
  return cells;
}

/** The frame's clock overlays for these places (docs/CONTRACTS.md "clock" overlay + "tz"). */
export function worldOverlays(tzs: string[], width = 800) {
  return worldLayout(tzs.length, width).map((c, i) => ({
    kind: "clock",
    tz: tzs[i],
    box: [c.x + 6, c.timeTop + Math.round(c.size * INK_TOP_RATIO), c.w - 12, Math.round(c.size * (BASELINE_RATIO - INK_TOP_RATIO)) + 6],
    baseline: c.baseline,
    ampm_baseline: c.baseline,
    size: c.size,
    weight: 500,
    tracking: c.size >= 90 ? -2 : -1,
    ampm_size: c.ampmSize,
    ampm_gap: Math.round(c.size * 0.06),
    align: "center",
  }));
}
