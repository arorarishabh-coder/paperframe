import { HAIR, INK, Label, MINUS, Page, PAPER, Text, VRule } from "../components";
import type { PanelProfile } from "../profile";
import type { PortfolioData } from "../types";

/**
 * Portfolio (user redesign 2026-10-06, "make it like Apple would"): the account summary the user
 * marked in Schwab (accounts value, cash & cash investments, day change, gain/loss), then a calm
 * table of positions with exactly their columns: symbol, quantity, price change %, market value,
 * today's $ change, gain/loss $. Positions run over as many pages as needed ("1 of 2"); every
 * page repeats the summary. The price change is a pill: filled when up, outlined when down.
 */
export const PORTFOLIO_ROWS = 12; // positions per page (inputs.ts splits the list with this)
const PAD_X = 32;
const ROW_H = 22;

const dollars = (n: number) => `$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
// No sign on amounts that round to zero ("$0", "0.00%", never "−$0").
const signed = (n: number) => `${Math.round(Math.abs(n)) === 0 ? "" : n < 0 ? MINUS : "+"}${dollars(n)}`;
const plain = (n: number) => `${n < 0 && Math.round(Math.abs(n)) !== 0 ? MINUS : ""}${dollars(n)}`;
const pct = (n: number) => `${Math.abs(n) < 0.005 ? "" : n < 0 ? MINUS : "+"}${Math.abs(n).toFixed(2)}%`;
const qty = (n: number) => `${n < 0 ? MINUS : ""}${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: Number.isInteger(n) ? 0 : 4 })}`; // shorts: a true minus

/** Column widths; the space left over is shared equally between the columns. */
const COLS = {
  symbol: { w: 120 },
  qty: { w: 100 },
  change: { w: 96 },
  value: { w: 134 },
  today: { w: 124 },
  gain: { w: 134 },
};

function Stat({ label, value, sub, big = false, width }: { label: string; value: string; sub?: string; big?: boolean; width: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width }}>
      <Label>{label}</Label>
      <Text style={{ fontSize: big ? 44 : 30, fontWeight: big ? 300 : 400, lineHeight: 1, letterSpacing: big ? -1 : -0.5, marginTop: big ? 8 : 14 }}>{value}</Text>
      {sub ? <Text style={{ fontSize: 16, marginTop: 6 }}>{sub}</Text> : null}
    </div>
  );
}

function Pill({ value }: { value: number }) {
  const up = value >= 0;
  return (
    <div style={{ display: "flex", justifyContent: "flex-end", width: COLS.change.w }}>
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          width: 86,
          height: 18,
          borderRadius: 9,
          border: `1.5px solid ${INK}`,
          backgroundColor: up ? INK : PAPER,
          color: up ? PAPER : INK,
          fontWeight: up ? 600 : 500, // white on black thins out at 1 bit: the heaviest face we ship
          fontSize: 16,
          letterSpacing: 0.3,
          lineHeight: 1,
        }}
      >
        {pct(value)}
      </div>
    </div>
  );
}

const cell = (w: number, right = true) => ({ display: "flex", width: w, fontSize: 16, justifyContent: right ? "flex-end" : "flex-start" }) as const;

export function PortfolioPage({ data, profile }: { data: PortfolioData; profile: PanelProfile }) {
  const inner = profile.width - PAD_X * 2;
  const gap = Math.floor((inner - Object.values(COLS).reduce((s, c) => s + c.w, 0)) / 5);
  const page = data.page ?? { index: 1, count: 1 };
  const statW = Math.floor((inner - 3 * 25) / 4);

  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `22px ${PAD_X}px 12px` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Label>Portfolio</Label>
        {/* Top right: what needs the owner (a Schwab reconnect) wins over the time stamp. */}
        <Text style={{ fontSize: 16, fontWeight: data.alert ? 600 : 500 }}>
          {`${data.alert ?? `${data.note} · ${data.asOf}`}${page.count > 1 ? ` · ${page.index} of ${page.count}` : ""}`}
        </Text>
      </div>

      {/* Account summary: the four figures the owner marked */}
      <div style={{ display: "flex", gap: 12, marginTop: 14 }}>
        <Stat big label="Accounts value" value={plain(data.accountValue)} width={statW + 12} />
        <VRule />
        <Stat label="Cash" value={data.cash == null ? "—" : plain(data.cash)} width={statW - 4} />
        <VRule />
        <Stat label="Day change" value={signed(data.dayChange)} sub={pct(data.dayChangePct)} width={statW - 4} />
        <VRule />
        <Stat label="Gain / loss" value={data.gain ? signed(data.gain.amount) : "—"} sub={data.gain ? pct(data.gain.pct) : undefined} width={statW - 4} />
      </div>

      {/* Positions */}
      <div style={{ display: "flex", alignItems: "flex-end", gap, marginTop: 18, paddingBottom: 4, borderBottom: `${HAIR}px solid ${INK}` }}>
        <Label style={{ width: COLS.symbol.w }}>Symbol</Label>
        <Label style={{ width: COLS.qty.w, justifyContent: "flex-end" }}>Qty</Label>
        <Label style={{ width: COLS.change.w, justifyContent: "flex-end" }}>Price</Label>
        <Label style={{ width: COLS.value.w, justifyContent: "flex-end" }}>Market value</Label>
        <Label style={{ width: COLS.today.w, justifyContent: "flex-end" }}>Today</Label>
        <Label style={{ width: COLS.gain.w, justifyContent: "flex-end" }}>Gain / loss</Label>
      </div>
      {data.holdings.slice(0, PORTFOLIO_ROWS).map((h) => (
        <div key={h.symbol} style={{ display: "flex", alignItems: "center", gap, height: ROW_H, borderBottom: `${HAIR}px solid ${INK}` }}>
          <Text style={{ ...cell(COLS.symbol.w, false), fontWeight: 600, fontSize: 17 }}>{h.symbol}</Text>
          <Text style={cell(COLS.qty.w)}>{qty(h.qty)}</Text>
          <Pill value={h.changePct} />
          <Text style={cell(COLS.value.w)}>{plain(h.value)}</Text>
          <Text style={cell(COLS.today.w)}>{signed(h.dayChange)}</Text>
          <Text style={cell(COLS.gain.w)}>{h.gain == null ? "—" : signed(h.gain)}</Text>
        </div>
      ))}

    </Page>
  );
}
