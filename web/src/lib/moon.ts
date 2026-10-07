/**
 * Moon phase from the date alone (no service needed): days since a known new moon, modulo the
 * synodic month. Accurate to about a day, which is all a frame needs.
 */
const SYNODIC = 29.530588853;
const NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14); // 2000-01-06 18:14 UTC

/** 0 = new, 0.25 = first quarter, 0.5 = full, 0.75 = last quarter. */
export function moonPhase(at = new Date()): number {
  const days = (at.getTime() - NEW_MOON_MS) / 86400e3;
  return (((days % SYNODIC) + SYNODIC) % SYNODIC) / SYNODIC;
}

/** A short name that fits a small cell; the drawn moon shows waxing or waning. */
export function moonName(p: number): string {
  if (p < 0.033 || p >= 0.967) return "New";
  if (p < 0.216) return "Crescent";
  if (p < 0.283) return "1st qtr";
  if (p < 0.467) return "Gibbous";
  if (p < 0.533) return "Full";
  if (p < 0.716) return "Gibbous";
  if (p < 0.783) return "Last qtr";
  return "Crescent";
}
