import { requirePageUser } from "@/lib/auth";
import { Holdings, type Lot } from "./holdings";
import ui from "../ui.module.css";

export const metadata = { title: "Portfolio · Paperframe" };

export default async function PortfolioPage() {
  const { supabase } = await requirePageUser();
  const { data: lots } = await supabase
    .from("portfolio_lots")
    .select("id, ticker, shares, cost_basis, account_label, hidden")
    .order("created_at");
  const tickers = [...new Set((lots ?? []).map((l) => l.ticker))];
  const { data: quotes } = tickers.length
    ? await supabase.from("quotes").select("ticker, name, last, prev_close, as_of").in("ticker", tickers)
    : { data: [] };
  const byTicker = new Map((quotes ?? []).map((q) => [q.ticker, q]));

  const rows: Lot[] = (lots ?? []).map((l) => {
    const q = byTicker.get(l.ticker);
    return {
      ...l,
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
      <Holdings lots={rows} asOf={asOf} />
      <p className={ui.fine}>For your own tracking only. Not investment advice. Quotes may be delayed.</p>
    </div>
  );
}
