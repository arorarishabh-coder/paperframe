import { POEMS, type Poem } from "@/lib/poems-data";
import { dayIndex } from "@/lib/words";

/** Northern-hemisphere season of a local date (the frame's users are in the US). */
export function seasonOf(localDate: string): NonNullable<Poem["season"]> {
  const m = Number(localDate.slice(5, 7));
  return m === 12 || m <= 2 ? "winter" : m <= 5 ? "spring" : m <= 8 ? "summer" : "autumn";
}

/** Poem of the day: one a day through the list, skipping poems named for another season ("Signs of Winter" in July). */
export function poemFor(localDate: string): Poem {
  const season = seasonOf(localDate);
  const fits = POEMS.filter((p) => !p.season || p.season === season);
  const d = dayIndex(localDate);
  return fits[((d % fits.length) + fits.length) % fits.length];
}
