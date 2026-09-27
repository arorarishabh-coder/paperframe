import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Quotes: Finnhub (free key) for holdings, Yahoo's chart API for price history, index levels and
 * as a fallback quote source. Market headlines from Finnhub's general news.
 */
export const INDICES = [
  { symbol: "^GSPC", name: "S&P 500" },
  { symbol: "^IXIC", name: "Nasdaq" },
  { symbol: "^DJI", name: "Dow Jones" },
  { symbol: "^RUT", name: "Russell 2000" },
  { symbol: "^TNX", name: "10-yr Treasury" },
  { symbol: "BTC-USD", name: "Bitcoin" },
] as const;

const UA = { "User-Agent": "Mozilla/5.0 (Paperframe e-ink frame; personal use)" };

async function getJson(url: string, headers: Record<string, string> = {}) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000), cache: "no-store" });
  if (!res.ok) throw new Error(`${new URL(url).host}: HTTP ${res.status}`);
  return res.json();
}

type Chart = { name: string | null; last: number | null; prevClose: number | null; closes: { day: string; close: number }[] };

/** Yahoo symbols use '-' where tickers use '.', e.g. BRK.B → BRK-B. */
const yahooSymbol = (t: string) => (t.startsWith("^") ? t : t.replace(/\./g, "-"));

export async function yahooChart(ticker: string, range = "1mo"): Promise<Chart> {
  const body = await getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(ticker))}?range=${range}&interval=1d`, UA);
  const r = body?.chart?.result?.[0];
  if (!r) throw new Error(`no chart for ${ticker}`);
  const ts: number[] = r.timestamp ?? [];
  const closes: (number | null)[] = r.indicators?.quote?.[0]?.close ?? [];
  const meta = r.meta ?? {};
  const series = ts
    .map((t, i) => ({ day: new Date(t * 1000).toISOString().slice(0, 10), close: closes[i] }))
    .filter((c): c is { day: string; close: number } => typeof c.close === "number");
  return {
    name: meta.shortName ?? meta.longName ?? null,
    last: meta.regularMarketPrice ?? series.at(-1)?.close ?? null,
    // NOT meta.chartPreviousClose: that's the close before the whole range (a month ago).
    // Normally the last bar is the latest session, so the previous close is the bar before it; if
    // Yahoo hasn't added today's bar yet (QA-79), the last bar itself is the previous close.
    prevClose: (() => {
      const marketDay = meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString().slice(0, 10) : null;
      const lastBar = series.at(-1);
      if (marketDay && lastBar && lastBar.day < marketDay) return lastBar.close;
      return series.at(-2)?.close ?? null;
    })(),
    closes: series,
  };
}

async function finnhubQuote(ticker: string): Promise<{ last: number; prevClose: number } | null> {
  const key = process.env.FINNHUB_API_KEY;
  if (!key) return null;
  const q = await getJson(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(ticker)}&token=${key}`);
  return q && q.c ? { last: q.c, prevClose: q.pc } : null; // c = 0 means Finnhub doesn't know the symbol
}

async function finnhubHeadlines(): Promise<string[]> {
  const key = process.env.FINNHUB_API_KEY;
  if (!key) return [];
  const raw = (await getJson(`https://finnhub.io/api/v1/news?category=general&token=${key}`)) as { headline: string; datetime: number }[];
  const items = raw
    .sort((a, b) => b.datetime - a.datetime)
    .map((n) => n.headline.trim())
    .filter((h) => h.length >= 20 && h.length <= 90);
  // Prefer headlines that fit the frame's line without an ellipsis (~62 chars, QA-82).
  const short = items.filter((h) => h.length <= 62);
  return (short.length >= 2 ? short : [...short, ...items.filter((h) => h.length > 62)]).slice(0, 2);
}

/** Refresh every ticker anyone holds, plus the six market indices. */
export async function refreshQuotes(opts: { userId?: string } = {}): Promise<{ tickers: number; succeeded: number; errors: string[] }> {
  const db = createAdminClient();
  let lotQuery = db.from("portfolio_lots").select("ticker");
  if (opts.userId) lotQuery = lotQuery.eq("user_id", opts.userId);
  const { data: lots } = await lotQuery;
  const held = [...new Set((lots ?? []).map((l) => l.ticker as string))];
  const all = [...held, ...INDICES.map((i) => i.symbol)];
  const errors: string[] = [];
  let succeeded = 0;
  const now = new Date().toISOString();

  for (const ticker of all) {
    try {
      const chart = await yahooChart(ticker).catch((e) => {
        errors.push(`${ticker} history: ${(e as Error).message}`);
        return null;
      });
      const fh = ticker.startsWith("^") || ticker.includes("-USD") ? null : await finnhubQuote(ticker).catch(() => null);
      const last = fh?.last ?? chart?.last ?? null;
      const prev = fh?.prevClose ?? chart?.prevClose ?? null;
      if (last == null) {
        errors.push(`${ticker}: no price from Finnhub or Yahoo`);
        continue;
      }
      const index = INDICES.find((i) => i.symbol === ticker);
      await db.from("quotes").upsert({
        ticker,
        name: index?.name ?? chart?.name ?? null,
        last,
        prev_close: prev,
        change_pct: prev ? ((last - prev) / prev) * 100 : null,
        source: fh ? "finnhub" : "yahoo",
        as_of: now,
      });
      if (chart?.closes.length) {
        await db.from("quote_history").upsert(chart.closes.map((c) => ({ ticker, day: c.day, close: c.close })), { onConflict: "ticker,day" });
      }
      succeeded++;
    } catch (e) {
      errors.push(`${ticker}: ${(e as Error).message}`);
    }
  }

  // Drop quotes and history for tickers nobody holds any more (indices always stay). Only on a
  // global run: a one-user run doesn't know what others hold.
  const { data: stored } = await db.from("quotes").select("ticker");
  const orphans = opts.userId ? [] : (stored ?? []).map((r) => r.ticker as string).filter((t) => !all.includes(t));
  if (orphans.length) {
    await db.from("quotes").delete().in("ticker", orphans);
    await db.from("quote_history").delete().in("ticker", orphans);
  }

  try {
    const headlines = await finnhubHeadlines();
    if (headlines.length) await db.from("ai_cache").upsert({ key: "market:headlines", value: JSON.stringify(headlines) });
  } catch (e) {
    errors.push(`headlines: ${(e as Error).message}`);
  }
  return { tickers: all.length, succeeded, errors };
}
