import "server-only";
import { createHash } from "node:crypto";
import type { RenderInput } from "@/render";
import type { AgendaData, DayData, WorldData, WordData, MedsData, IdiomData, HistoryData, PoemData, SkyData, Clock, CommuteData, HomeData, MorningData, NewsData, NotesData, Now, PageType, PortfolioData, RemindersData, RoutineData, SportsData, EventsData } from "@/render/types";
import { noteWhen } from "@/lib/notes-text";
import { cleanWorldClocks, worldPlace } from "@/lib/world-clocks";
import { loadDoodle } from "@/lib/doodle";
import { NEWS_SOURCES } from "@/lib/news-sources";
import type { Settings } from "@/lib/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { INDICES } from "./markets";
import { isUsable, loadSnapshot, nowFrom, weatherDataFrom, type Units } from "./weather";
import { safeFetch } from "./safe-fetch";
import { ensurePanel } from "./photo-panel";
import { getSchwabLink, schwabFrameNote, schwabStatus } from "./schwab";
import { binsOn } from "@/lib/bins";
import { activeRoutine, doneToday, listRoutines, localParts, resultsDue, resultsWhen, ROUTINE_LAYOUT, routineData, routineHash, routineResults } from "@/lib/routines";
import { cleanTeams, loadSnapshots } from "./sports";
import { choiceOf, loadEvents, WHEN_LABELS } from "./events";
import { describeWeather } from "@/render/weather-codes";
import { PORTFOLIO_ROWS } from "@/render/pages/portfolio";
import { paginateMeds } from "@/render/pages/meds";
import { textWidth } from "@/render/components";
import { wordSetFor } from "@/lib/words";
import { idiomSetFor } from "@/lib/idioms";
import { poemFor } from "@/lib/poems";
import { eventsOn } from "./onthisday";
import { skyTonight } from "./sky";
import { dosesBetween, listMeds, peopleOf, scheduledOn, SLOT_LABELS, SLOTS, yesterdaySummary } from "@/lib/meds";

/**
 * Turns a user's live data into render inputs, one per frame item, each with a fingerprint of
 * everything drawn. Bump RENDER_VERSION when a page layout changes so every bitmap is redrawn.
 */
const RENDER_VERSION = "r27"; // r27: QA fixes (sky moon times, event room); r26: learning pages (word set, idiom, on this day, poem, night sky); r25: Word of the day + Medicines pages; r24: Events page (single-word caps); r23: Sports page; trash/recycling icons; portfolio from Schwab numbers

/** The morning briefing is on the frame from 5 AM until 9 AM, local time (7.6). */
const MORNING_FROM = 5;
const MORNING_TO = 9;

export type PageItem = { page: PageType; item_id: string; hash: string; build: () => Promise<RenderInput> };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function clockFor(timeZone: string, at = new Date()): Clock & { year: number; month: number; day: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric", weekday: "long", hour: "numeric", minute: "2-digit", hour12: true })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const month = Number(parts.month) - 1;
  const day = Number(parts.day);
  const year = Number(parts.year);
  return {
    time: `${parts.hour}:${parts.minute}`,
    ampm: (parts.dayPeriod ?? "AM").toUpperCase(),
    date: `${MONTHS[month]} ${day}, ${year}`,
    weekday: parts.weekday,
    shortDate: `${parts.weekday}, ${MONTHS[month]} ${day}`,
    year,
    month,
    day,
  };
}

const fingerprint = (v: unknown) => createHash("sha1").update(RENDER_VERSION + JSON.stringify(v)).digest("hex");
// Fund companies: "Roundhill Memory ETF" says more as "Memory ETF" (two Roundhill funds read the same).
const ISSUERS = /^(iShares|Vanguard|SPDR|Invesco|Schwab|Roundhill|Global X|ARK|Direxion|ProShares|Fidelity|First Trust|VanEck|WisdomTree|Amplify|Defiance|Franklin|JPMorgan|Janus Henderson|Pacer|Simplify|Xtrackers|Avantis|Dimensional|GraniteShares|Grayscale|YieldMax|Tidal|Sprott|Range|Themes)\s+/i;
const shortName = (n: string | null, fallback: string) =>
  (n ?? fallback)
    .replace(/[®™©]/g, "")
    .replace(/\s+Index(?=\s+(Fund|ETF)\b)/gi, "") // "S&P 500 Index Fund" → "S&P 500 Fund"
    .replace(/\b(ETF|Fund)\b.*$/i, "$1") // "… ETF Trust", "… Fund Investor Shares"
    .replace(ISSUERS, (m: string, _issuer: string, _at: number, str: string) =>
      // Only for funds, and only when something besides "ETF" is left: "Roundhill Memory ETF" → "Memory ETF".
      /\b(ETF|Fund)$/i.test(str.trim()) && str.slice(m.length).trim().split(/\s+/).length > 1 ? "" : m,
    )
    .replace(/,?\s+(Inc\.?|Incorporated|Corporation|Corp\.?|Co\.?|Ltd\.?|plc|Holdings|Company|Class [A-Z]|New)\b\.?/gi, "")
    .replace(/\s+ETF$/i, " ETF")
    .replace(/\s*&$/, "") // "JPMorgan Chase & Co." → "JPMorgan Chase"
    .trim(); // no slicing: the page drops whole words that don't fit, never cuts one

/** Feed images: allow-listed news CDNs only, images only, at most 8 MB (QA-70). */
async function download(url: string): Promise<Buffer | undefined> {
  return (await safeFetch(url, { maxBytes: 8_000_000, types: /^image\//i, timeoutMs: 10000 })) ?? undefined;
}

export async function pageItems(s: Settings & { city: string | null; lat: number | null; lon: number | null; units: Units }): Promise<PageItem[]> {
  const db = createAdminClient();
  const uid = s.user_id;
  const clock = clockFor(s.timezone);
  const { year, month, day, ...clockOnly } = clock;
  // The device redraws the time each minute, so the time is NOT part of any fingerprint; the date is.
  const dateKey = clock.date;

  // ---------------------------------------------------------------- data
  const loaded = s.lat != null && s.lon != null ? await loadSnapshot(s.lat, s.lon, s.units) : null;
  // A snapshot that is hours old (outage) or from before today isn't "now" (QA-74): treat as missing.
  const snap = loaded && isUsable(loaded) ? loaded : null;
  const now: Now | null = snap ? nowFrom(snap, s.units) : null;
  // What the Home/Photo pages actually draw: whole degrees and an icon, not raw floats (QA-63).
  const drawnNow = now ? { t: Math.round(now.temp), hi: Math.round(now.hi), lo: Math.round(now.lo), icon: describeWeather(now.code, now.isDay).icon, u: now.unit } : null;

  // While Schwab is connected its holdings replace the manual ones (kept for when it's disconnected).
  // An expired sign-in keeps showing the last synced holdings, with a reconnect line.
  const schwabLink = await getSchwabLink(uid);
  const schwab = schwabStatus(schwabLink);
  let lotsQuery = db.from("portfolio_lots").select("ticker, shares, hidden, cost_basis, account_label, market_value, last_price, day_change, day_change_pct").eq("user_id", uid);
  lotsQuery = schwab.state === "off" ? lotsQuery.is("connection_provider", null) : lotsQuery.eq("connection_provider", "schwab");
  const { data: lots } = await lotsQuery;
  const tickers = [...new Set((lots ?? []).map((l) => l.ticker as string))];
  const symbols = [...tickers, ...INDICES.map((i) => i.symbol)];
  const { data: quotes } = await db.from("quotes").select("ticker, name, last, prev_close, as_of").in("ticker", symbols);
  const q = new Map((quotes ?? []).map((r) => [r.ticker as string, r]));
  const since = new Date(Date.now() - 32 * 86400_000).toISOString().slice(0, 10);
  // Explicit limit: PostgREST caps at 1000 rows by default, which would drop the newest days (QA-83).
  const { data: hist } = await db.from("quote_history").select("ticker, day, close").in("ticker", symbols).gte("day", since).order("day").limit(20000);
  const closes = new Map<string, { day: string; close: number }[]>();
  for (const h of hist ?? []) (closes.get(h.ticker) ?? closes.set(h.ticker, []).get(h.ticker)!).push({ day: h.day, close: Number(h.close) });

  const { data: prefs } = await db.from("news_prefs").select("source, enabled").eq("user_id", uid);
  const off = new Set((prefs ?? []).filter((p) => !p.enabled).map((p) => p.source));
  const sources = NEWS_SOURCES.filter((n) => !off.has(n.id)).map((n) => n.id as string);
  const { data: stories } = sources.length
    ? await db
        .from("news_items")
        .select("url, section, title, frame_title, extract, image_url, published_at")
        .in("source", sources)
        .not("extract", "is", null)
        .order("published_at", { ascending: false, nullsFirst: false })
        .limit(12)
    : { data: [] };

  // ---------------------------------------------------------------- portfolio numbers
  const priced = (lots ?? []).filter((l) => q.get(l.ticker)?.last != null);
  const valueOf = (l: { ticker: string; shares: number }) => Number(l.shares) * Number(q.get(l.ticker)!.last);
  const total = priced.reduce((sum, l) => sum + valueOf(l), 0);
  const dayChange = priced.reduce((sum, l) => {
    const r = q.get(l.ticker)!;
    return sum + Number(l.shares) * (Number(r.last) - Number(r.prev_close ?? r.last));
  }, 0);
  const dayChangePct = total - dayChange ? (dayChange / (total - dayChange)) * 100 : 0;
  const nyToday = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  const lastSession = tickers.map((t) => (closes.get(t) ?? []).at(-1)?.day).filter(Boolean).sort().at(-1);
  const dayLabel = !lastSession || lastSession === nyToday ? "today" : new Date(`${lastSession}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
  const pct = (sym: string) => {
    const r = q.get(sym);
    return r?.last != null && r.prev_close ? ((Number(r.last) - Number(r.prev_close)) / Number(r.prev_close)) * 100 : null;
  };

  const items: PageItem[] = [];

  // ---------------------------------------------------------------- home (always)
  const home: HomeData = {
    clock: clockOnly,
    month: { year, month, today: day },
    weather: now,
    portfolio:
      schwab.state !== "off" && schwabLink?.market_value != null
        ? {
            total: Number(schwabLink.market_value),
            changePct:
              schwabLink.day_change != null && schwabLink.account_value != null && Number(schwabLink.account_value) - Number(schwabLink.day_change)
                ? (Number(schwabLink.day_change) / (Number(schwabLink.account_value) - Number(schwabLink.day_change))) * 100
                : 0,
          }
        : priced.length
          ? { total, changePct: dayChangePct }
          : null,
    markets: (["^GSPC", "^IXIC", "^DJI"] as const)
      .map((sym, i) => ({ name: ["S&P 500", "Nasdaq", "Dow"][i], changePct: pct(sym) }))
      .filter((m): m is { name: string; changePct: number } => m.changePct != null),
    topStory: stories?.[0] ? { title: stories[0].title, dek: stories[0].extract ?? "" } : null,
  };
  items.push({
    page: "home",
    item_id: "home",
    hash: fingerprint({ ...home, weather: drawnNow, portfolio: home.portfolio && { t: Math.round(home.portfolio.total), c: home.portfolio.changePct.toFixed(2) }, clock: dateKey }),
    build: async () => ({ type: "home", data: home }),
  });

  // ---------------------------------------------------------------- weather (needs a city)
  if (snap && s.city) {
    const w = { ...weatherDataFrom(snap, s.units, s.city, clockOnly), art: s.weather_art ?? "cat" };
    items.push({ page: "weather", item_id: "weather", hash: fingerprint({ ...w, clock: [dateKey, w.clock.time, w.clock.ampm] }), build: async () => ({ type: "weather", data: w }) });
  }

  // ---------------------------------------------------------------- photos (one item per photo)
  const { data: photos } = await db.from("photos").select("id, user_id, original_path, panel_path, caption").eq("user_id", uid).order("position").order("created_at");
  for (const p of photos ?? []) {
    items.push({
      page: "photos",
      item_id: p.id,
      hash: fingerprint({ p: p.id, path: p.original_path, caption: p.caption ?? "", w: drawnNow, dateKey }),
      build: async () => {
        // The stored panel bitmap (4 shades), created once per photo, not the original (QA-63).
        const panelPath = await ensurePanel(p);
        const { data: blob } = await db.storage.from("photos").download(panelPath);
        if (!blob) throw new Error(`panel for photo ${p.id} missing`);
        return { type: "photos", data: { panel: Buffer.from(await blob.arrayBuffer()), caption: p.caption ?? "", clock: clockOnly, weather: now } };
      },
    });
  }

  // ---------------------------------------------------------------- portfolio (needs priced holdings)
  const shown = priced.filter((l) => !l.hidden);
  // With Schwab connected the page shows Schwab's own numbers (user: "these do not match"): each
  // position's market value and day change from Schwab, totals over every position like its Account
  // Summary. No quote needed, so a symbol Finnhub/Yahoo can't price still shows.
  const schwabRows = schwab.state !== "off" ? (lots ?? []).filter((l) => !l.hidden && l.market_value != null) : [];
  if (shown.length || schwabRows.length) {
    // Portfolio value per day over ~1 month, using each holding's latest close on or before that day.
    const days = [...new Set(tickers.flatMap((t) => (closes.get(t) ?? []).map((c) => c.day)))].sort();
    const history = days.map((d) =>
      priced.reduce((sum, l) => {
        const series = closes.get(l.ticker) ?? [];
        const c = [...series].reverse().find((x) => x.day <= d)?.close ?? Number(q.get(l.ticker)!.last);
        return sum + Number(l.shares) * c;
      }, 0),
    );
    const labelDays = days.length >= 4 ? [0, 1, 2, 3].map((k) => days[Math.round((k * (days.length - 1)) / 3)]) : days;
    const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    const fmtLevel = (sym: string, v: number) =>
      sym === "^TNX" ? `${v.toFixed(2)}%` : v.toLocaleString("en-US", { maximumFractionDigits: v >= 1000 ? 0 : 2 });
    const asOf = (quotes ?? []).map((r) => r.as_of).filter(Boolean).sort().at(-1);
    // Every shown holding (one row per ticker across accounts), its share of the shown total, and its month.
    const unpricedShown = new Set((lots ?? []).filter((l) => !l.hidden && q.get(l.ticker)?.last == null).map((l) => l.ticker)).size;
    const holdingsOnFrame = [...new Set(shown.map((l) => l.ticker as string))]
      .map((t) => {
        const mine = shown.filter((l) => l.ticker === t);
        const value = mine.reduce((v, l) => v + valueOf(l), 0);
        const r = q.get(t)!;
        const dayChange = mine.reduce((v, l) => v + Number(l.shares) * (Number(r.last) - Number(r.prev_close ?? r.last)), 0);
        const gain = mine.every((l) => l.cost_basis != null && Number(l.cost_basis) > 0) ? value - mine.reduce((v, l) => v + Number(l.shares) * Number(l.cost_basis), 0) : null;
        // Weight = share of the big total (hidden holdings count there too; the strip shows them as "Hidden").
        // The sparkline ends at the current price, so it agrees with today's arrow during market hours.
        const series = (closes.get(t) ?? []).slice(-21).map((c) => c.close);
        return { symbol: t, name: shortName(r.name, t), qty: mine.reduce((v, l) => v + Number(l.shares), 0), value, changePct: pct(t) ?? 0, dayChange, gain, weight: total ? value / total : 0, spark: series.length ? [...series, Number(r.last)] : [] };
      })
      .sort((a, b) => b.value - a.value);
    // Gain on cost: only when every shown holding has an average cost (a partial number would mislead).
    const costed = priced.every((l) => l.cost_basis != null && Number(l.cost_basis) > 0); // same holdings as the big total
    const cost = costed ? priced.reduce((v, l) => v + Number(l.shares) * Number(l.cost_basis), 0) : 0;
    const gain = costed && cost > 0 ? { amount: total - cost, pct: ((total - cost) / cost) * 100 } : null;
    const fromSchwab = schwabRows.length > 0;
    if (fromSchwab) {
      holdingsOnFrame.length = 0;
      for (const t of [...new Set(schwabRows.map((l) => l.ticker as string))]) {
        const mine = schwabRows.filter((l) => l.ticker === t);
        const value = mine.reduce((v, l) => v + Number(l.market_value), 0);
        const costed2 = mine.every((l) => l.cost_basis != null && Number(l.cost_basis) > 0);
        holdingsOnFrame.push({
          symbol: t,
          name: shortName(q.get(t)?.name ?? null, t),
          qty: mine.reduce((v, l) => v + Number(l.shares), 0),
          value,
          changePct: Number(mine[0].day_change_pct ?? 0),
          dayChange: mine.reduce((v, l) => v + Number(l.day_change ?? 0), 0),
          gain: costed2 ? value - mine.reduce((v, l) => v + Number(l.shares) * Number(l.cost_basis), 0) : null,
          weight: 0,
          spark: [],
        });
      }
      holdingsOnFrame.sort((a, b) => b.value - a.value);
    }
    const sx = schwabLink;
    const sAccount = sx?.account_value != null ? Number(sx.account_value) : null;
    const sDay = sx?.day_change != null ? Number(sx.day_change) : null;
    const sMv = sx?.market_value != null ? Number(sx.market_value) : null;
    const sCost = sx?.cost_basis != null ? Number(sx.cost_basis) : null;
    const syncedAt = sx?.last_ok_at ? new Date(sx.last_ok_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: s.timezone }) : null;
    const data: PortfolioData = {
      asOf: fromSchwab && syncedAt ? syncedAt : asOf ? new Date(asOf).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: s.timezone }) : "—",
      total: fromSchwab && sMv != null ? sMv : total,
      // Schwab's day change % is of the accounts value at the start of the day.
      dayChange: fromSchwab && sDay != null ? sDay : dayChange,
      dayChangePct: fromSchwab && sDay != null && sAccount != null && sAccount - sDay ? (sDay / (sAccount - sDay)) * 100 : dayChangePct,
      dayLabel,
      range: "1M",
      rangeChangePct: history.length > 1 && history[0] ? ((history.at(-1)! - history[0]) / history[0]) * 100 : 0,
      history: history.length > 1 ? history : [total, total],
      historyLabels: labelDays.map(fmtDay),
      markets: INDICES.filter((i) => q.get(i.symbol)?.last != null).map((i) => {
        const r = q.get(i.symbol)!;
        const last = Number(r.last);
        const prev = Number(r.prev_close ?? last);
        const change = i.symbol === "^TNX" ? `${last - prev >= 0 ? "+" : "−"}${Math.abs(last - prev).toFixed(2)}` : `${last >= prev ? "+" : "−"}${Math.abs(((last - prev) / prev) * 100).toFixed(2)}%`;
        return { name: i.name, value: fmtLevel(i.symbol, last), change, up: last >= prev, spark: (closes.get(i.symbol) ?? []).slice(-24).map((c) => c.close) };
      }),
      holdings: holdingsOnFrame,
      holdingsCount: holdingsOnFrame.length,
      accountValue: schwab.state !== "off" && schwabLink?.account_value != null ? Number(schwabLink.account_value) : total,
      cash: schwab.state !== "off" && schwabLink?.cash != null ? Number(schwabLink.cash) : null,
      accounts: new Set(shown.map((l) => l.account_label ?? "")).size,
      gain: fromSchwab && sMv != null && sCost ? { amount: sMv - sCost, pct: ((sMv - sCost) / Math.abs(sCost)) * 100 } : gain,
      headlines: [],
      // QA-62: say so when some holdings have no price (typo, delisted), instead of silently leaving them out.
      note: fromSchwab ? "Schwab" : schwab.state === "off" ? "Delayed quotes" : "Schwab · delayed quotes",
      alert: schwabFrameNote(schwab, s.timezone) ?? (unpricedShown && !fromSchwab ? `${unpricedShown} holding${unpricedShown === 1 ? " has" : "s have"} no price: check the ticker in the app` : null),
    };
    const { data: hl } = await db.from("ai_cache").select("value").eq("key", "market:headlines").maybeSingle();
    try {
      data.headlines = hl ? (JSON.parse(hl.value) as string[]).slice(0, 2) : [];
    } catch {
      data.headlines = [];
    }
    // Fingerprint only what the page draws: every redraw is an e-ink refresh (headlines, the other
    // markets' levels and sub-pixel weight changes aren't on the page).
    const drawn = {
      ...data,
      asOf: "",
      headlines: [],
      markets: [],
      holdings: data.holdings.map((h) => ({ ...h, name: "", value: Math.round(h.value), dayChange: Math.round(h.dayChange), gain: h.gain == null ? null : Math.round(h.gain), changePct: +h.changePct.toFixed(2), weight: 0, spark: [] })),
      history: [],
      historyLabels: [],
      rangeChangePct: 0,
    };
    // Every position, PORTFOLIO_ROWS per page; the frame cycles through the pages (user ask 2026-10-06).
    // The first page keeps the id "portfolio" (push / preview), the rest are "portfolio-2", "portfolio-3"…
    const pages = Math.max(1, Math.ceil(data.holdings.length / PORTFOLIO_ROWS));
    for (let i = 0; i < pages; i++) {
      const pageData: PortfolioData = { ...data, holdings: data.holdings.slice(i * PORTFOLIO_ROWS, (i + 1) * PORTFOLIO_ROWS), page: { index: i + 1, count: pages } };
      const pageDrawn = { ...drawn, holdings: drawn.holdings.slice(i * PORTFOLIO_ROWS, (i + 1) * PORTFOLIO_ROWS), page: pageData.page };
      items.push({ page: "portfolio", item_id: i ? `portfolio-${i + 1}` : "portfolio", hash: fingerprint({ ...pageDrawn, dateKey }), build: async () => ({ type: "portfolio", data: pageData }) });
    }
  }

  // ---------------------------------------------------------------- news (3 stories per screen)
  const list = stories ?? [];
  const hour24 = (Number(clock.time.split(":")[0]) % 12) + (clock.ampm === "PM" ? 12 : 0);
  const edition = hour24 < 12 ? "Morning" : hour24 < 17 ? "Afternoon" : "Evening";
  for (let i = 0; i < list.length && i < 12; i += 3) {
    const trio = list.slice(i, i + 3);
    const screen = i / 3 + 1;
    items.push({
      page: "news",
      item_id: `news-${screen}`,
      hash: fingerprint({ trio: trio.map((t) => [t.url, t.frame_title ?? t.title, t.extract, t.image_url]), dateKey, edition }),
      build: async () => {
        const data: NewsData = {
          clock: clockOnly,
          edition,
          stories: await Promise.all(
            trio.map(async (t) => ({
              kicker: t.section ?? "News",
              title: t.frame_title ?? t.title, // AI-written, sized to the column
              body: t.extract ?? "",
              image: t.image_url ? await download(t.image_url) : undefined,
            })),
          ),
        };
        return { type: "news", data };
      },
    });
  }

  // ---------------------------------------------------------------- commute (only while drive times are fresh)
  const { data: places } = await db.from("places").select("id, kind, label, position").eq("user_id", uid).order("position");
  const { data: times } = await db.from("commute_times").select("place_id, minutes, typical_minutes, distance_m, via, fetched_at").eq("user_id", uid).not("minutes", "is", null);
  const freshAfter = Date.now() - 90 * 60_000; // the job runs 6 AM–10 PM; overnight the page drops out
  const byPlace = new Map((times ?? []).filter((t) => new Date(t.fetched_at as string).getTime() > freshAfter).map((t) => [t.place_id as string, t]));
  const rows = (places ?? [])
    .filter((p) => p.kind === "place" && byPlace.has(p.id))
    .slice(0, 3)
    .map((p) => {
      const t = byPlace.get(p.id)!;
      const m = Number(t.distance_m ?? 0);
      const distance = s.units === "metric" ? `${(m / 1000).toFixed(1)} km` : `${(m / 1609.344).toFixed(1)} mi`;
      return { label: p.label as string, minutes: Number(t.minutes), typical: Number(t.typical_minutes ?? t.minutes), via: (t.via as string | null) ?? null, distance };
    });
  if (rows.length) {
    const newest = Math.max(...[...byPlace.values()].map((t) => new Date(t.fetched_at as string).getTime()));
    const updated = new Intl.DateTimeFormat("en-US", { timeZone: s.timezone, hour: "numeric", minute: "2-digit" }).format(new Date(newest));
    const from = ((places ?? []).find((p) => p.kind === "home")?.label as string | undefined) ?? "Home";
    const data: CommuteData = { clock: clockOnly, updated, from, rows };
    items.push({ page: "commute", item_id: "commute", hash: fingerprint({ rows, updated, from, dateKey }), build: async () => ({ type: "commute", data }) });
  }

  // ---------------------------------------------------------------- notes (only while there are any)
  const { data: notes } = await db
    .from("notes")
    .select("id, body, author, created_at, doodle_path")
    .eq("user_id", uid)
    .is("removed_at", null)
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    .order("created_at", { ascending: false })
    .limit(4);
  if (notes?.length) {
    const data: NotesData = {
      clock: clockOnly,
      notes: notes.map((n) => ({ body: n.body as string, byline: [n.author, noteWhen(n.created_at as string, s.timezone)].filter(Boolean).join(" · ") })),
    };
    // Drawings are fetched only when the page is actually redrawn; the note id stands in for them in the hash.
    items.push({
      page: "notes",
      item_id: "notes",
      hash: fingerprint({ notes: data.notes, drawings: notes.map((n) => (n.doodle_path ? n.id : null)), dateKey }),
      build: async () => {
        const withDoodles = await Promise.all(
          data.notes.map(async (n, i) => {
            const path = notes[i].doodle_path as string | null;
            const png = path ? await loadDoodle(path) : null;
            return png ? { ...n, doodle: `data:image/png;base64,${png.toString("base64")}` } : n;
          }),
        );
        // A drawing that can't be loaded still gets a line, so the page is never empty.
        return { type: "notes", data: { ...data, notes: withDoodles.map((n) => (n.body || n.doodle ? n : { ...n, body: "Sent a drawing" })) } };
      },
    });
  }

  // ---------------------------------------------------------------- Apple: sleep + reminders (pushed by the iPhone shortcut)
  const tz = s.timezone;
  const localDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
  const hm = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  const dur = (m: number) => `${Math.floor(m / 60)} h ${m % 60} m`;
  const { data: night } = await db.from("sleep_nights").select("*").eq("user_id", uid).eq("night", localDate(new Date())).maybeSingle();
  const sleep = night
    ? {
        asleep: night.asleep_min ? `Slept ${dur(night.asleep_min)}` : `In bed ${dur(night.in_bed_min ?? 0)}`,
        detail: [
          night.deep_min != null ? `Deep ${dur(night.deep_min)}` : night.asleep_min && night.in_bed_min ? `In bed ${dur(night.in_bed_min)}` : null,
          night.rem_min != null ? `REM ${dur(night.rem_min)}` : null,
          night.bedtime && night.wake_at ? `${hm(night.bedtime)}–${hm(night.wake_at)}` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      }
    : null;

  const { data: rl } = await db.from("reminder_lists").select("list_name, items, received_at").eq("user_id", uid).maybeSingle();
  const listItems = ((rl?.items as { title: string; due: string | null }[] | undefined) ?? []);
  // A list the phone hasn't refreshed in 3 days is probably out of date: leave it off the frame.
  if (rl && listItems.length && Date.now() - new Date(rl.received_at as string).getTime() < 3 * 86400e3) {
    const today = localDate(new Date());
    const fmtDue = (iso: string | null) => {
      if (!iso) return null;
      const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso); // an all-day reminder: already a local date
      const d = new Date(dateOnly ? `${iso}T12:00:00Z` : iso);
      const day = dateOnly ? iso : localDate(d);
      const time = dateOnly ? "12:00 AM" : new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(d);
      const timed = time !== "12:00 AM";
      if (day < today) return "Overdue";
      if (day === today) return timed ? `Today ${time}` : "Today";
      if (d.getTime() - Date.now() < 6 * 86400e3) return new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(d) + (timed ? ` ${time}` : "");
      return new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" }).format(d);
    };
    const data: RemindersData = {
      clock: clockOnly,
      list: rl.list_name as string,
      updated: hm(rl.received_at as string),
      items: listItems.map((i) => ({ title: i.title, due: fmtDue(i.due) })),
    };
    items.push({ page: "reminders", item_id: "reminders", hash: fingerprint({ list: data.list, items: data.items, updated: data.updated, dateKey }), build: async () => ({ type: "reminders", data }) });
  }

  // ---------------------------------------------------------------- calendar: Agenda page + today's events
  const nowMs = Date.now();
  const { data: evs } = await db
    .from("calendar_events")
    .select("title, location, start_at, end_at, all_day, day")
    .eq("user_id", uid)
    .lte("start_at", new Date(nowMs + 8 * 86400e3).toISOString())
    .or(`end_at.gte.${new Date(nowMs - 86400e3).toISOString()},start_at.gte.${new Date(nowMs - 2 * 86400e3).toISOString()}`) // multi-day events that began earlier too
    .order("start_at")
    .limit(400);
  const todayKey = localDate(new Date());
  // Calendar days by date arithmetic (not 24 h steps), so daylight-saving changes never skip or repeat a day.
  const addDays = (k: string, n: number) => new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10) + n)).toISOString().slice(0, 10);
  const dayKeys = Array.from({ length: 7 }, (_, i) => addDays(todayKey, i));
  const agendaLabel = (k: string, i: number) =>
    i === 0 ? "Today" : i === 1 ? "Tomorrow" : new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" }).format(new Date(`${k}T12:00:00Z`));
  // Each event's first and last calendar day (all-day ends are exclusive dates; timed ends are instants).
  const spans = (evs ?? []).map((e) => {
    const startMs = new Date(e.start_at).getTime();
    const endMs = e.end_at ? new Date(e.end_at).getTime() : null;
    const first = e.all_day ? ((e.day as string | null) ?? e.start_at.slice(0, 10)) : localDate(new Date(startMs));
    const last = e.all_day
      ? endMs && endMs > startMs ? addDays(new Date(endMs).toISOString().slice(0, 10), -1) : first
      : endMs && endMs > startMs ? localDate(new Date(endMs - 1)) : first;
    return { e, startMs, endMs, first, last: last < first ? first : last };
  });
  const agendaDays = dayKeys.map((k, i) => ({
    label: agendaLabel(k, i),
    bins: binsOn(k, s),
    events: spans
      .filter((x) => x.first <= k && k <= x.last)
      .filter((x) => k !== todayKey || x.e.all_day || x.endMs === null || x.endMs > nowMs) // today: drop what has ended
      .map((x) => {
        // First day: start time. Last day of a multi-day event: "Until 5:00 PM". Days between: "All day".
        const time = x.e.all_day ? "All day" : k === x.first ? hm(x.e.start_at) : k === x.last && x.e.end_at ? `Until ${hm(x.e.end_at)}` : "All day";
        return { time, sort: time === "All day" ? 0 : k === x.first ? x.startMs : 1, title: x.e.title as string, location: (x.e.location as string | null) ?? null };
      })
      .sort((a, b) => a.sort - b.sort)
      .map(({ time, title, location }) => ({ time, title, location })),
  }));
  // ---------------------------------------------------------------- World Clock (places from Settings)
  const worldPlaces = cleanWorldClocks(s.world_clocks);
  if (worldPlaces.length) {
    const at = new Date();
    const data: WorldData = { clock: clockOnly, places: worldPlaces.map((w) => worldPlace(w, s.timezone, at)) };
    // The date and offset change at most hourly; the frame ticks the minutes itself.
    items.push({ page: "world", item_id: "world", hash: fingerprint({ p: data.places.map((x) => [x.label, x.tz, x.date, x.offset]) }), build: async () => ({ type: "world", data }) });
  }

  // ---------------------------------------------------------------- My Day: today + email tasks
  const { data: msLink } = await db.from("oauth_links").select("mail_enabled").eq("user_id", uid).eq("provider", "microsoft").maybeSingle();
  const { data: mt } = msLink?.mail_enabled ? await db.from("mail_tasks").select("tasks, mail_count, updated_at").eq("user_id", uid).maybeSingle() : { data: null };
  const mail: DayData["mail"] = mt
    ? { tasks: (mt.tasks as NonNullable<DayData["mail"]>["tasks"]) ?? [], note: `From ${mt.mail_count} email${mt.mail_count === 1 ? "" : "s"} · ${hm(mt.updated_at as string)}` }
    : null;
  const nextDay = agendaDays.slice(1).find((d) => d.events.length) ?? null;
  if (agendaDays[0].events.length || mail?.tasks.length) {
    const day: DayData = { clock: clockOnly, today: agendaDays[0].events, next: nextDay, mail };
    items.push({ page: "day", item_id: "day", hash: fingerprint({ today: day.today, next: day.next, tasks: mail?.tasks, dateKey }), build: async () => ({ type: "day", data: day }) });
  }
  const todayEvents = agendaDays[0].events.map((e) => ({ time: e.time, title: e.title }));
  if (agendaDays.some((d) => d.events.length || d.bins.length)) {
    const data: AgendaData = { clock: clockOnly, days: agendaDays };
    // Finished events drop out of `days`, so the hash changes and the page re-renders through the day.
    items.push({ page: "agenda", item_id: "agenda", hash: fingerprint({ days: agendaDays, dateKey }), build: async () => ({ type: "agenda", data }) });
  }

  // ---------------------------------------------------------------- morning briefing (5–9 AM local)
  if (hour24 >= MORNING_FROM && hour24 < MORNING_TO) {
    const top = list[0];
    const newest = notes?.[0];
    const data: MorningData = {
      clock: clockOnly,
      weather: now,
      outlook: snap?.text?.outlook || null,
      commute: rows.map((r) => ({ label: r.label, minutes: r.minutes, typical: r.typical })),
      story: top ? { title: (top.frame_title as string | null) ?? top.title, body: top.extract ?? "" } : null,
      note: newest ? { body: (newest.body as string) || (s.pages_enabled.includes("notes") ? "Sent you a drawing. It's on the Notes page." : "Sent you a drawing."), byline: [newest.author, noteWhen(newest.created_at as string, s.timezone)].filter(Boolean).join(" · ") } : null,
      sleep,
      today: todayEvents,
    };
    items.push({
      page: "morning",
      item_id: "morning",
      hash: fingerprint({ ...data, weather: drawnNow, clock: dateKey }),
      build: async () => ({ type: "morning", data }),
    });
  }

  // ---------------------------------------------------------------- local events (Ticketmaster)
  const evChoice = choiceOf(s as Parameters<typeof choiceOf>[0]);
  // Only what's still ahead: past days, and today's events that have already started, drop off.
  const evToday = new Intl.DateTimeFormat("en-CA", { timeZone: s.timezone }).format(new Date());
  const evNow = new Intl.DateTimeFormat("en-GB", { timeZone: s.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  const evList = (evChoice ? await loadEvents(evChoice) : null)?.filter((e) => e.date > evToday || (e.date === evToday && (!e.time || e.time.slice(0, 5) >= evNow)));
  if (evChoice && evList?.length) {
    const near = evChoice.label ? ` near ${evChoice.label}` : " nearby";
    const fmtTime = (t: string | null) => {
      if (!t) return null;
      const [h, m] = t.split(":").map(Number);
      return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
    };
    const kindOf = (e: (typeof evList)[number]) => [e.segment === "Arts & Theatre" ? "Arts" : e.segment, e.genre].filter(Boolean).join(" · ") + (e.priceFrom ? ` · from $${Math.round(e.priceFrom)}` : "");
    const data: EventsData = {
      title: `${WHEN_LABELS[evChoice.when].replace("Next 7 days", "This week").replace("Next 14 days", "Next two weeks")}${near}`,
      source: "Events from Ticketmaster",
      events: evList.slice(0, 8).map((e) => {
        const d = new Date(`${e.date}T12:00:00Z`);
        return {
          weekday: new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(d),
          day: String(d.getUTCDate()),
          name: e.name,
          where: [fmtTime(e.time), e.venue].filter(Boolean).join(" · "),
          kind: kindOf(e),
        };
      }),
    };
    items.push({ page: "events", item_id: "events", hash: fingerprint({ data, dateKey }), build: async () => ({ type: "events", data }) });
  }

  // ---------------------------------------------------------------- sports (followed teams)
  const followed = cleanTeams(s.sports_teams);
  if (followed.length) {
    const snaps = await loadSnapshots(followed);
    const tz = s.timezone;
    const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
    const time = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
    const today = dayKey(new Date().toISOString());
    const tomorrow = dayKey(new Date(Date.now() + 86400e3).toISOString());
    const day = (iso: string) => {
      const k = dayKey(iso);
      const ms = new Date(iso).getTime() - Date.now();
      if (k === today) return "Today";
      if (k === tomorrow) return "Tomorrow";
      if (Math.abs(ms) < 6 * 86400e3) return new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(new Date(iso));
      return new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" }).format(new Date(iso));
    };
    const where = (g: { home: boolean; opp: string }) => `${g.home ? "vs" : "at"} ${g.opp}`;
    // The game clock changes every few minutes; the period alone keeps redraws to score changes.
    const period = (d: string) => d.replace(/\s*-?\s*\d{1,2}:\d{2}\s*$/, "").replace(/\s*\d{1,3}'\+?\d*'?$/, "").trim();
    // Join parts with " · " while they fit (about `max` characters); later parts are dropped whole.
    const fitLine = (parts: string[], max: number) =>
      parts.filter(Boolean).reduce((acc, p) => (!acc ? p.slice(0, max + 8) : `${acc} · ${p}`.length <= max ? `${acc} · ${p}` : acc), "");
    const data: SportsData = {
      updated: `Updated ${time(new Date().toISOString())}`,
      teams: snaps.map((t) => ({
        abbr: t.abbr,
        name: t.name.split(" ").reduce((acc, w) => (!acc ? w : `${acc} ${w}`.length <= 22 ? `${acc} ${w}` : acc), ""), // whole words only
        record: t.record,
        live: t.live ? fitLine([`${t.abbr} ${t.live.us}–${t.live.them} ${t.live.opp}`, period(t.live.detail)], 30) : null,
        last: t.last ? { result: t.last.result, text: fitLine([`${t.last.us}–${t.last.them} ${where(t.last)}`, day(t.last.when)], 30) } : null,
        next: t.next ? fitLine([`Next: ${day(t.next.when)} ${time(t.next.when)} ${where(t.next)}`, t.next.tv ?? ""], 34) : null,
      })),
    };
    // Fingerprint without the "updated" time: the page redraws when a score or schedule changes.
    items.push({ page: "sports", item_id: "sports", hash: fingerprint({ teams: data.teams, dateKey }), build: async () => ({ type: "sports", data }) });
  }

  // ---------------------------------------------------------------- Learning pages (fixed lists, no AI)
  // All drawn here once a day and carried to the frame in its one daily sync; the frame turns
  // through the cards on its own (rotate on visit), so a new card never needs the server.
  {
    const today = localParts(s.timezone).date;
    const set = wordSetFor(today);
    set.forEach(({ word: w, label }, i) => {
      const tag = { label, n: i + 1, of: set.length };
      const data: WordData = { clock: clockOnly, ...w, tag };
      items.push({ page: "word", item_id: `word-${i + 1}`, hash: fingerprint({ w, tag, dateKey }), build: async () => ({ type: "word", data }) });
    });

    const idioms = idiomSetFor(today);
    idioms.forEach(({ idiom: d, label }, i) => {
      const tag = { label, n: i + 1, of: idioms.length };
      const data: IdiomData = { clock: clockOnly, ...d, tag };
      items.push({ page: "idiom", item_id: `idiom-${i + 1}`, hash: fingerprint({ d, tag, dateKey }), build: async () => ({ type: "idiom", data }) });
    });

    const poem = poemFor(today);
    const poemData: PoemData = { clock: clockOnly, title: poem.title, author: poem.author, lines: poem.lines };
    items.push({ page: "poem", item_id: "poem", hash: fingerprint({ poem, dateKey }), build: async () => ({ type: "poem", data: poemData }) });

    // Wikipedia, once a day for everyone (cached): only fetched when this page is on.
    const events = s.pages_enabled.includes("history") ? await eventsOn(today) : null;
    const year = Number(today.slice(0, 4));
    (events ?? []).forEach((e, i) => {
      const data: HistoryData = { clock: clockOnly, year: e.year, yearsAgo: year - e.year, text: e.text, n: i + 1, of: events!.length };
      items.push({ page: "history", item_id: `history-${i + 1}`, hash: fingerprint({ e, i, of: events!.length, dateKey }), build: async () => ({ type: "history", data }) });
    });

    // Needs the weather city; worked out locally (no API).
    if (s.lat != null && s.lon != null) {
      const sky = skyTonight(s.lat, s.lon, s.timezone, today, (s.city ?? "").split(",")[0] || "Tonight");
      const data: SkyData = { clock: clockOnly, ...sky };
      items.push({ page: "sky", item_id: "sky", hash: fingerprint({ sky, dateKey }), build: async () => ({ type: "sky", data }) });
    }
  }

  // ---------------------------------------------------------------- Medicines: today's plan (ticks are in the app)
  const meds = await listMeds(uid);
  if (meds.length) {
    const today = localParts(s.timezone).date;
    const todays = meds.filter((m) => scheduledOn(m, today));
    const slots = SLOTS.filter((sl) => todays.some((m) => m.slots.includes(sl)));
    const people = peopleOf(todays).map((name) => ({
      name,
      cells: slots.map((sl) => todays.filter((m) => m.person === name && m.slots.includes(sl)).map((m) => ({ name: m.name, dose: m.dose, note: m.note }))),
    }));
    const { pages, more } = paginateMeds(people, slots.length);
    const week = await dosesBetween(uid, addDays(today, -7), addDays(today, -1));
    const y = yesterdaySummary(meds, week, today, s.timezone);
    // Shown only while the family is ticking (anything in the past week), so it never nags a frame
    // whose owner doesn't use ticks. Whole entries only, then "+N more": nothing cut mid-name.
    let yesterday: string | null = null;
    if (y && week.length) {
      if (!y.missed.length) yesterday = `Yesterday: all ${y.due} ticked`;
      else if (y.missed.length === y.due) yesterday = `Yesterday: none of the ${y.due} doses ticked`;
      else {
        const room = more ? 62 : 80;
        const parts = y.missed.map((x) => `${x.name} (${x.person}, ${SLOT_LABELS[x.slot].toLowerCase()})`);
        let shown = 0;
        const line = (n: number) => `Not ticked yesterday: ${parts.slice(0, n).join(", ")}${n < parts.length ? ` +${parts.length - n} more` : ""}`;
        while (shown < parts.length && textWidth(line(shown + 1)) <= room) shown++;
        yesterday = shown ? line(shown) : `Not ticked yesterday: ${parts.length} ${parts.length === 1 ? "dose" : "doses"}`;
      }
    }
    // Nothing due today (e.g. a weekly pill on another day): no page.
    if (slots.length) {
      pages.forEach((page, i) => {
        const data: MedsData = {
          clock: clockOnly,
          slots: slots.map((k) => ({ key: k, label: SLOT_LABELS[k] })),
          people: page,
          page: pages.length > 1 ? { n: i + 1, of: pages.length } : null,
          more: i === pages.length - 1 ? more : 0,
          yesterday: i === 0 ? yesterday : null,
        };
        items.push({ page: "meds", item_id: i ? `meds-${i + 1}` : "meds", hash: fingerprint({ data: { ...data, clock: null }, dateKey }), build: async () => ({ type: "meds", data }) });
      });
    }
  }

  // ---------------------------------------------------------------- kids' routine (only during its window)
  const allRoutines = await listRoutines(uid);
  const routine = activeRoutine(allRoutines, s.timezone);
  if (routine) {
    const today = localParts(s.timezone).date;
    const done = await doneToday(routine.id, today);
    const data = routineData(routine, done, clockOnly);
    items.push({ page: "routine", item_id: routine.id, hash: routineHash(routine, done, today), build: async () => ({ type: "routine", data }) });
  } else {
    // Habit tracker: a routine's results page during its results hour (bedtime results the next
    // morning, morning results after school), when something was ticked that day.
    for (const { routine: r, day } of resultsDue(allRoutines, s.timezone)) {
      const res = await routineResults(r, day); // null when nothing was ticked: another child's may still show
      if (!res) continue;
      const data: RoutineData = { ...routineData(r, res.done, clockOnly), results: { when: resultsWhen(r, day, s.timezone), message: res.message, week: res.week } };
      items.push({ page: "routine", item_id: `results-${r.id}`, hash: fingerprint({ v: ROUTINE_LAYOUT, r: [r.name, r.child_name, r.steps], res }), build: async () => ({ type: "routine", data }) });
    }
  }

  return items;
}
