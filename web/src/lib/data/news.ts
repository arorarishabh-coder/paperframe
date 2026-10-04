import "server-only";
import { XMLParser } from "fast-xml-parser";
import { NEWS_SOURCES } from "@/lib/news-sources";
import { createAdminClient } from "@/lib/supabase/admin";
import { digestStory, fitWhole, FRAME_EXTRACT_MAX, FRAME_TITLE_MAX } from "./ai";
import { safeFetch } from "./safe-fetch";

const KEEP = 30; // per category (PRD §8 kept 40 overall; categories, 2026-10-04)
const UA = { "User-Agent": "Mozilla/5.0 (Paperframe e-ink frame; personal use)" };

type FeedItem = { url: string; source: string; section: string; title: string; description: string; image: string | null; published_at: string | null };

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", textNodeName: "#text" });

const text = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (typeof v === "object" && "#text" in (v as object)) return String((v as Record<string, unknown>)["#text"]);
  return "";
};
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', ndash: "–", mdash: "—", hellip: "…" };
/** Decode named, decimal and hex entities (QA-85: "&#x27;" must not show literally). */
const decodeEntities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : " ";
    }
    return NAMED[e.toLowerCase()] ?? " ";
  });
const stripHtml = (s: string) =>
  decodeEntities(s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
const isHttpUrl = (u: string) => {
  try {
    return ["http:", "https:"].includes(new URL(u).protocol);
  } catch {
    return false;
  }
};

function imageOf(item: Record<string, unknown>): string | null {
  const pick = (v: unknown): string | null => {
    const arr = Array.isArray(v) ? v : v ? [v] : [];
    // Prefer the widest media:content / thumbnail offered.
    const withUrl = arr.filter((m) => m && typeof m === "object" && (m as Record<string, string>)["@url"]) as Record<string, string>[];
    withUrl.sort((a, b) => Number(b["@width"] ?? 0) - Number(a["@width"] ?? 0));
    return withUrl[0]?.["@url"] ?? null;
  };
  const enclosure = item.enclosure as Record<string, string> | undefined;
  return (
    pick(item["media:content"]) ??
    pick(item["media:thumbnail"]) ??
    (enclosure?.["@type"]?.startsWith("image/") ? enclosure["@url"] : null) ??
    null
  );
}

async function fetchFeed(src: (typeof NEWS_SOURCES)[number]): Promise<FeedItem[]> {
  const res = await fetch(src.url, { headers: UA, signal: AbortSignal.timeout(15000), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const doc = xml.parse(await res.text());
  const raw = doc?.rss?.channel?.item ?? doc?.feed?.entry ?? [];
  const items = (Array.isArray(raw) ? raw : [raw]) as Record<string, unknown>[];
  return items
    .map((it) => {
      const link = text(it.link) || ((it.link as Record<string, string> | undefined)?.["@href"] ?? "");
      const pub = text(it.pubDate) || text(it.published) || text(it.updated);
      const date = pub ? new Date(pub) : null;
      return {
        url: link.trim(),
        source: src.id,
        section: src.section,
        title: stripHtml(text(it.title)),
        description: stripHtml(text(it.description) || text(it.summary)).slice(0, 1200),
        image: imageOf(it),
        published_at: date && !isNaN(date.getTime()) ? date.toISOString() : null,
      };
    })
    .filter((i) => isHttpUrl(i.url) && i.title.length > 10);
}

/** Two headlines about the same story (different outlets) share most of their significant words. */
const words = (t: string) => new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 3));
function similar(a: string, b: string): boolean {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return false;
  let both = 0;
  for (const w of A) if (B.has(w)) both++;
  return both / Math.min(A.size, B.size) >= 0.7;
}

/** The article's own paragraphs, so summaries are grounded in the story, not just the teaser. */
async function articleText(url: string): Promise<string> {
  try {
    // Only the news sites themselves, HTML only, at most 3 MB (QA-70).
    const body = await safeFetch(url, { maxBytes: 3_000_000, types: /text\/html|application\/xhtml/i });
    if (!body) return "";
    const html = body.toString("utf8");
    const paras = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => stripHtml(m[1])).filter((p) => p.length > 60);
    return paras.join("\n").slice(0, 12000);
  } catch {
    return "";
  }
}

/**
 * Sources at least one frame owner reads (a source is on unless they switched it off). Feeds nobody
 * reads are neither fetched nor sent to the AI.
 */
async function sourcesInUse(): Promise<Set<string>> {
  const db = createAdminClient();
  const { data: frames } = await db.from("devices").select("user_id").not("user_id", "is", null);
  const owners = [...new Set((frames ?? []).map((f) => f.user_id as string))];
  if (!owners.length) return new Set(NEWS_SOURCES.map((n) => n.id));
  const { data: prefs } = await db.from("news_prefs").select("user_id, source, enabled").in("user_id", owners);
  const off = new Map<string, Set<string>>();
  for (const p of prefs ?? []) if (!p.enabled) (off.get(p.user_id) ?? off.set(p.user_id, new Set()).get(p.user_id)!).add(p.source);
  return new Set(NEWS_SOURCES.filter((n) => owners.some((u) => !off.get(u)?.has(n.id))).map((n) => n.id));
}

const categoryOf = new Map<string, string>(NEWS_SOURCES.map((n) => [n.id, n.category]));

/**
 * Ingest the feeds people read, de-duplicate, keep the newest 30 per category, and write AI digests
 * for new stories (at most `maxDigests` per run, to bound cost and run time).
 */
export async function refreshNews(maxDigests = 12): Promise<{ fetched: number; added: number; digested: number; errors: string[] }> {
  const db = createAdminClient();
  const errors: string[] = [];
  const all: FeedItem[] = [];
  const inUse = await sourcesInUse();
  for (const src of NEWS_SOURCES.filter((n) => inUse.has(n.id))) {
    try {
      all.push(...(await fetchFeed(src)));
    } catch (e) {
      errors.push(`${src.id}: ${(e as Error).message}`);
    }
  }

  const { data: existing } = await db.from("news_items").select("url, title, published_at, source");
  const known = existing ?? [];
  // Once a category holds 30, a story older than its oldest kept one would be deleted straight away: skip it.
  const floors = new Map<string, string>();
  for (const cat of new Set(categoryOf.values())) {
    const dates = known.filter((k) => categoryOf.get(k.source) === cat).map((k) => k.published_at ?? "").sort();
    if (dates.length >= KEEP) floors.set(cat, dates[dates.length - KEEP]);
  }
  const fresh: FeedItem[] = [];
  for (const item of all.sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""))) {
    const floor = floors.get(categoryOf.get(item.source) ?? "");
    if (floor && (item.published_at ?? "") <= floor) continue;
    if (known.some((k) => k.url === item.url || similar(k.title, item.title))) continue;
    if (fresh.some((f) => f.url === item.url || similar(f.title, item.title))) continue;
    fresh.push(item);
  }
  const perCat = new Map<string, number>();
  const toAdd = fresh.filter((f) => {
    const c = categoryOf.get(f.source) ?? "";
    perCat.set(c, (perCat.get(c) ?? 0) + 1);
    return (perCat.get(c) ?? 0) <= KEEP;
  });
  if (toAdd.length) {
    const { error } = await db.from("news_items").insert(
      toAdd.map((i) => ({ url: i.url, source: i.source, section: i.section, title: i.title, feed_description: i.description, extract: null, image_url: i.image, published_at: i.published_at })),
    );
    if (error) errors.push(`insert: ${error.message}`);
  }

  // Keep only the newest 30 per category (and their cached summaries); stories from retired sources go.
  const { data: ordered } = await db.from("news_items").select("id, url, source").order("published_at", { ascending: false, nullsFirst: false });
  const seen = new Map<string, number>();
  const drop = (ordered ?? []).filter((r) => {
    const c = categoryOf.get(r.source);
    if (!c) return true;
    seen.set(c, (seen.get(c) ?? 0) + 1);
    return (seen.get(c) ?? 0) > KEEP;
  });
  if (drop.length) {
    await db.from("news_items").delete().in("id", drop.map((d) => d.id));
    await db.from("ai_cache").delete().in("key", drop.map((d) => `news:${d.url}`));
  }

  // AI digests for stories that don't have one yet, newest first.
  const { data: pending } = await db
    .from("news_items")
    .select("id, url, title, feed_description")
    .or("extract.is.null,frame_title.is.null")
    .in("source", [...inUse])
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(maxDigests);
  let digested = 0;
  for (const p of pending ?? []) {
    try {
      const body = (await articleText(p.url)) || p.feed_description || "";
      if (body.length < 80) {
        // Too little text to summarize honestly: use the feed's own description as-is.
        await db.from("news_items").update({ extract: fitWhole(p.feed_description || p.title, FRAME_EXTRACT_MAX), frame_title: fitWhole(p.title, FRAME_TITLE_MAX) }).eq("id", p.id);
        continue;
      }
      const d = await digestStory(p.title, body);
      await db.from("news_items").update({ extract: d.extract, frame_title: d.headline }).eq("id", p.id);
      await db.from("ai_cache").upsert({ key: `news:${p.url}`, value: d.summary });
      digested++;
    } catch (e) {
      errors.push(`digest ${p.url}: ${(e as Error).message}`);
    }
  }
  return { fetched: all.length, added: toAdd.length, digested, errors };
}
