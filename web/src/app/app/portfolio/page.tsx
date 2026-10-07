import { requirePageUser } from "@/lib/auth";
import { getSchwabLink, schwabConfigured, schwabStatus } from "@/lib/data/schwab";
import { ensureSettings } from "@/lib/settings";
import { Holdings, type Lot } from "./holdings";
import { SchwabCard } from "./schwab-card";
import ui from "../ui.module.css";

export const metadata = { title: "Portfolio · Paperframe" };

export default async function PortfolioPage({ searchParams }: { searchParams: Promise<{ schwab?: string }> }) {
  const { supabase, user } = await requirePageUser();
  const schwab = schwabStatus(await getSchwabLink(user.id));
  const flash = (await searchParams).schwab;
  const tz = (await ensureSettings(user.id)).timezone || "America/Chicago";
  const { data: lots } = await supabase
    .from("portfolio_lots")
    .select("id, ticker, shares, cost_basis, account_label, hidden, connection_provider")
    .order("created_at");
  const tickers = [...new Set((lots ?? []).map((l) => l.ticker))];
  const { data: quotes } = tickers.length
    ? await supabase.from("quotes").select("ticker, name, last, prev_close, as_of").in("ticker", tickers)
    : { data: [] };
  const byTicker = new Map((quotes ?? []).map((q) => [q.ticker, q]));

  const rows: Lot[] = (lots ?? []).map((l) => {
    const q = byTicker.get(l.ticker);
    const { connection_provider, ...rest } = l;
    return {
      ...rest,
      synced: connection_provider === "schwab",
      offFrame: schwab.state !== "off" && connection_provider !== "schwab",
      shares: Number(l.shares),
      cost_basis: l.cost_basis === null ? null : Number(l.cost_basis),
      name: q?.name ?? null,
      last: q?.last == null ? null : Number(q.last),
      prev_close: q?.prev_close == null ? null : Number(q.prev_close),
    };
  });
  const asOf = (quotes ?? []).map((q) => q.as_of).filter(Boolean).sort().at(-1) ?? null;

  return (
    <div className={ui.page}>
      <section>
        <h1 className={ui.title}>Portfolio</h1>
        <p className={ui.lede}>
          Holdings for the frame&apos;s portfolio page. Prices update after the market closes on weekdays.
        </p>
      </section>
      <SchwabCard
        v={{
          configured: schwabConfigured(),
          ...schwab,
          holdings: rows.filter((r) => r.synced).length,
          manual: rows.filter((r) => !r.synced).length,
          timeZone: tz,
          flash: typeof flash === "string" ? flash.slice(0, 20) : null,
        }}
      />
      <Holdings lots={rows} asOf={asOf} />
      <p className={ui.fine}>For your own tracking only. Not investment advice. Quotes may be delayed.</p>
    </div>
  );
}
