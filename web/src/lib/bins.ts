/**
 * Trash & recycling days (2026-10-07): which collections fall on a calendar date. Days of the week
 * are 0 = Sunday … 6 = Saturday; recycling may be every other week, counted from `anchor` (any date
 * in a recycling week). Pure date arithmetic on "YYYY-MM-DD" keys (no time zones, no DST).
 */
export type Bin = "trash" | "recycling";
export type BinSettings = { trash_day: number | null; recycling_day: number | null; recycling_every: number; recycling_anchor: string | null };

const dayNumber = (k: string) => Math.round(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)) / 86400e3);
const weekday = (k: string) => new Date(`${k}T12:00:00Z`).getUTCDay();

export function binsOn(dateKey: string, s: BinSettings): Bin[] {
  const out: Bin[] = [];
  const wd = weekday(dateKey);
  if (s.trash_day != null && wd === s.trash_day) out.push("trash");
  if (s.recycling_day != null && wd === s.recycling_day) {
    if (s.recycling_every !== 2 || !s.recycling_anchor) out.push("recycling");
    else {
      // The recycling day in the anchor's Sunday–Saturday week, then every 14 days from it.
      const a = dayNumber(s.recycling_anchor) - weekday(s.recycling_anchor) + s.recycling_day;
      if ((((dayNumber(dateKey) - a) % 14) + 14) % 14 === 0) out.push("recycling");
    }
  }
  return out;
}
