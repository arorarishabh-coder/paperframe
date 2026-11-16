import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * "On this day" (user ask 2026-11-16) from Wikipedia's selected anniversaries: the same hand-picked
 * list editors put on the Main Page each day. One request per calendar date, shared by every frame
 * and cached in ai_cache, so it runs once a day at the morning tick. Nothing about the user is sent.
 * Text is CC BY-SA; the page credits Wikipedia.
 */
const UA = { "User-Agent": "Mozilla/5.0 (Paperframe e-ink frame; personal use)", "Api-User-Agent": "Paperframe e-ink frame (personal use)" };
export const MAX_EVENTS = 6;

export type HistoryEvent = { year: number; text: string };

// Mass deaths and atrocities are left out of a page the family glances at all day; the rest of
// history (wars included) stays.
const GRIM = /\b(kill(?:ed|ing|s)?|massacre[ds]?|murder(?:ed|s)?|execut(?:ed|ion)|hanged|beheaded|genocide|bomb(?:ed|ing|ings)?|terror(?:ist|ism)?|shooting|crash(?:ed|es)?|died|dead|deaths?|casualties|fatalit\w*|perish\w*|lost their lives|suicide|assassinat\w*|lynch\w*|rape\w*|abuse\w*|atrocit\w*|holocaust|famine|earthquake|tsunami|sank|sinking|explosion|exploded)\b/i;

export const clean = (t: string) =>
  t
    .replace(/\s*\((?:pictured|depicted|shown|illustrated)[^)]*\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();

/** Up to six events for the page, gentle ones first, spread across the centuries, oldest first. */
export function pickEvents(all: HistoryEvent[]): HistoryEvent[] {
  const ok = all.filter((e) => Number.isFinite(e.year) && e.text && e.text.length <= 260);
  const gentle = ok.filter((e) => !GRIM.test(e.text));
  const pool = (gentle.length >= 3 ? gentle : ok).slice().sort((a, b) => a.year - b.year);
  if (pool.length <= MAX_EVENTS) return pool;
  // Evenly spaced through the sorted list, so one century doesn't fill the day.
  return Array.from({ length: MAX_EVENTS }, (_, k) => pool[Math.round((k * (pool.length - 1)) / (MAX_EVENTS - 1))]);
}

async function fetchDay(month: string, day: string): Promise<HistoryEvent[]> {
  const res = await fetch(`https://api.wikimedia.org/feed/v1/wikipedia/en/onthisday/selected/${month}/${day}`, { headers: UA, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!res.ok) throw new Error(`Wikipedia on-this-day ${res.status}`);
  const j = (await res.json()) as { selected?: { year?: number; text?: string }[] };
  return (j.selected ?? []).map((e) => ({ year: Number(e.year), text: clean(String(e.text ?? "")) }));
}

/** Today's picks for a local date ("2026-11-16"); null when Wikipedia can't be reached and nothing is cached. */
export async function eventsOn(localDate: string): Promise<HistoryEvent[] | null> {
  const db = createAdminClient();
  const key = `onthisday:${localDate}`;
  const { data } = await db.from("ai_cache").select("value").eq("key", key).maybeSingle();
  if (data?.value) {
    try {
      return JSON.parse(data.value) as HistoryEvent[];
    } catch {
      /* refetch */
    }
  }
  const [, month, day] = localDate.split("-");
  try {
    const picks = pickEvents(await fetchDay(month, day));
    if (!picks.length) return null;
    await db.from("ai_cache").upsert({ key, value: JSON.stringify(picks), expires_at: new Date(Date.now() + 3 * 86_400_000).toISOString() });
    // Old days are no use again (next year's list differs): tidy them away.
    await db.from("ai_cache").delete().like("key", "onthisday:%").lt("expires_at", new Date().toISOString());
    return picks;
  } catch (e) {
    console.error("on this day:", (e as Error).message);
    return null;
  }
}
