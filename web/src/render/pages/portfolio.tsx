import { Change, HAIR, INK, Label, money, Page, PAPER, seriesPath, Sparkline, Text, textWidth, Tri } from "../components";
import type { PanelProfile } from "../profile";
import type { PortfolioData } from "../types";

/**
 * Portfolio at a glance (redesign, user ask 2026-10-06): the total with today's move and the gain
 * on cost, a month chart, an allocation strip showing where the money is, then every holding with
 * its own month sparkline. 1-bit: tones are patterns, never grey.
 */
const PAD_X = 30;
const ROW_H = 31;
const COL_GAP = 30;
const UNIT_PX = 9; // one textWidth unit at 16px Literata medium ("Microsoft" = 8 units ≈ 70 px), with a little margin
const NAME_PX = 9.6; // safer per-unit width for names: a word that might not fit is left out, never clipped
const MIN_SLICE = 0.025; // smaller holdings join "Other" in the strip

/** Fills for the allocation strip, darkest first. Ids are local to each <svg>. */
function Fills() {
  return (
    <defs>
      <pattern id="f1" width="2" height="2" patternUnits="userSpaceOnUse">
        <rect width="1" height="1" fill={INK} />
        <rect x="1" y="1" width="1" height="1" fill={INK} />
      </pattern>
      <pattern id="f2" width="5" height="5" patternUnits="userSpaceOnUse">
        <path d="M0 5 L5 0" stroke={INK} strokeWidth={1.4} />
      </pattern>
      <pattern id="f3" width="4" height="4" patternUnits="userSpaceOnUse">
        <rect width="2" height="2" fill={INK} />
      </pattern>
      <pattern id="f4" width="6" height="4" patternUnits="userSpaceOnUse">
        <rect width="6" height="1.2" fill={INK} />
      </pattern>
      <pattern id="f5" width="4" height="4" patternUnits="userSpaceOnUse">
        <rect width="1" height="1" fill={INK} />
      </pattern>
    </defs>
  );
}
const FILL = [INK, "url(#f1)", "url(#f2)", "url(#f3)", "url(#f4)", "url(#f5)"];

function Chart({ values, width, height }: { values: number[]; width: number; height: number }) {
  const line = seriesPath(values, width, height - 6, 4);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <defs>
        <pattern id="dots" width="4" height="4" patternUnits="userSpaceOnUse">
          <rect width="1" height="1" fill={INK} />
        </pattern>
      </defs>
      {[0.33, 0.66].map((f) => (
        <line key={f} x1={0} y1={Math.round(height * f) + 0.5} x2={width} y2={Math.round(height * f) + 0.5} stroke={INK} strokeWidth={1} strokeDasharray="1 4" />
      ))}
      <path d={`${line} L${width},${height} L0,${height} Z`} fill="url(#dots)" />
      <path d={line} fill="none" stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
      <rect x={0} y={height - 1} width={width} height={1} fill={INK} />
    </svg>
  );
}

type Slice = { label: string; weight: number };

/** The strip: one block per holding, as wide as its share; labels under the blocks that have room. */
function Allocation({ slices, width }: { slices: Slice[]; width: number }) {
  const H = 20;
  const GAP = 2;
  const usable = width - GAP * (slices.length - 1);
  let x = 0;
  const blocks = slices.map((s, i) => {
    const w = Math.max(3, Math.round(usable * s.weight));
    const b = { ...s, x, w, fill: s.label === "Other" || s.label === "Hidden" ? PAPER : FILL[i % FILL.length] };
    x += w + GAP;
    return b;
  });
  // The rounding remainder goes to the last block so the strip is exactly full width.
  if (blocks.length) blocks[blocks.length - 1].w = Math.max(3, width - blocks[blocks.length - 1].x);
  const label = (b: (typeof blocks)[number]) => {
    const pct = `${Math.round(b.weight * 100)}%`;
    const fits = (t: string) => textWidth(t) * UNIT_PX + 4 <= b.w;
    return fits(`${b.label} ${pct}`) ? `${b.label} ${pct}` : fits(b.label) ? b.label : ""; // never a bare % without its ticker
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", width }}>
      <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`}>
        {Fills()}
        {blocks.map((b) => (
          <g key={b.label}>
            <rect x={b.x} y={0} width={b.w} height={H} fill={b.fill} />
            <rect x={b.x + 0.5} y={0.5} width={b.w - 1} height={H - 1} fill="none" stroke={INK} strokeWidth={1} />
          </g>
        ))}
      </svg>
      <div style={{ display: "flex", position: "relative", height: 22, width }}>
        {blocks.map((b) => {
          const t = label(b);
          return t ? (
            <Text key={b.label} style={{ position: "absolute", left: b.x, top: 3, fontSize: 16, lineHeight: 1 }}>
              {t}
            </Text>
          ) : null;
        })}
      </div>
    </div>
  );
}

/** As many whole words as fit ("JPMorgan Chase" → "JPMorgan"); never a cut word, never "…". */
function wholeWords(name: string, units: number) {
  const out: string[] = [];
  for (const w of name.split(/\s+/).filter(Boolean)) {
    if (textWidth([...out, w].join(" ")) + 0.55 * out.length > units) break;
    out.push(w);
  }
  return out.join(" ").replace(/[,;:&\-–—]+$/, "").trim();
}

/** Ticker width at 17px semibold, measured on the panel render (W ≈ 24 px, GOOGL ≈ 60 px). */
function tickerPx(t: string) {
  let w = 0;
  for (const c of t) w += /W/.test(c) ? 24 : /M/.test(c) ? 19 : /[0-9]/.test(c) ? 10.5 : /[.\-]/.test(c) ? 5 : 12;
  return Math.ceil(w);
}

type Cols = { tick: number; value: number; chg: number };
const SPARK = 44;

/** Column widths sized to the widest ticker / value / change on the page (no overlaps with $9,876,543 or "WWWWW"). */
function columns(hs: PortfolioData["holdings"]): Cols {
  const px = (t: string, size = 16) => Math.ceil(textWidth(t) * UNIT_PX * (size / 16)) + 4;
  return {
    tick: Math.max(52, ...hs.map((h) => tickerPx(h.symbol) + 6)),
    value: Math.max(60, ...hs.map((h) => px(money(h.value)))),
    chg: Math.max(54, ...hs.map((h) => px(`${Math.abs(h.changePct).toFixed(1)}%`) + 12)),
  };
}

function Holding({ h, width, c }: { h: PortfolioData["holdings"][number]; width: number; c: Cols }) {
  const TICK = c.tick;
  const VALUE = c.value;
  const CHG = c.chg;
  const nameW = Math.max(0, width - TICK - SPARK - VALUE - CHG - 4 * 7);
  return (
    <div style={{ display: "flex", alignItems: "center", height: ROW_H, borderBottom: `${HAIR}px solid ${INK}`, gap: 7 }}>
      <Text style={{ width: TICK, fontSize: 17, fontWeight: 600 }}>{h.symbol}</Text>
      <Text style={{ width: nameW, flexShrink: 0, fontSize: 16, overflow: "hidden", whiteSpace: "nowrap" }}>{wholeWords(h.name, nameW / NAME_PX)}</Text>
      {h.spark.length > 1 ? <Sparkline values={h.spark} width={SPARK} height={18} /> : <div style={{ display: "flex", width: SPARK }} />}
      <Text style={{ width: VALUE, fontSize: 16, justifyContent: "flex-end" }}>{money(h.value)}</Text>
      <Change value={h.changePct} size={16} digits={1} style={{ width: CHG, justifyContent: "flex-end" }} />
    </div>
  );
}

export function PortfolioPage({ data: raw, profile }: { data: PortfolioData; profile: PanelProfile }) {
  const data = { ...raw, holdings: [...raw.holdings].sort((a, b) => b.value - a.value) };
  const inner = profile.width - PAD_X * 2;
  const chartW = 372;
  const colW = (inner - COL_GAP) / 2;

  // Strip: holdings of 2.5% or more, the rest as "Other".
  // Weights are shares of the big total; what's left over is hidden holdings (still part of the total).
  const over = Math.max(1, data.holdings.reduce((s, h) => s + h.weight, 0)); // never more than a full strip
  const byWeight = data.holdings.map((h) => ({ ...h, weight: h.weight / over })).sort((a, b) => b.weight - a.weight);
  let big = byWeight.filter((h) => h.weight >= MIN_SLICE);
  if (!big.length) big = byWeight.slice(0, 5); // many tiny holdings: still name the largest few
  const rest = byWeight.filter((h) => !big.includes(h)).reduce((s, h) => s + h.weight, 0);
  const hiddenShare = Math.max(0, 1 - byWeight.reduce((s, h) => s + h.weight, 0));
  const slices: Slice[] = [
    ...big.map((h) => ({ label: h.symbol, weight: h.weight })),
    ...(rest > 0.001 ? [{ label: "Other", weight: rest }] : []),
    ...(hiddenShare > 0.005 ? [{ label: "Hidden", weight: hiddenShare }] : []),
  ];

  // Rows: as many as fit in two columns; if some don't, the last cell says how many and how much.
  const rows = 7;
  const room = rows * 2;
  const overflow = data.holdings.length > room;
  const listed = overflow ? data.holdings.slice(0, room - 1) : data.holdings;
  const hidden = data.holdings.slice(listed.length);
  const cols = [listed.slice(0, rows), listed.slice(rows, rows * 2)];
  const cols_ = columns(listed);

  const head = `Portfolio · ${data.holdingsCount} holding${data.holdingsCount === 1 ? "" : "s"}${data.accounts > 1 ? ` · ${data.accounts} accounts` : ""}`;
  const markets = data.markets.slice(0, 3);

  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `20px ${PAD_X}px 10px` }}>
      {/* Total, today, gain | month chart */}
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <Label>{head}</Label>
          <Text style={{ fontSize: 66, fontWeight: 300, lineHeight: 1, letterSpacing: -1.5, marginTop: 6 }}>{money(data.total)}</Text>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
            <Change value={data.dayChangePct} size={22} />
            <Text style={{ fontSize: 18 }}>{`${data.dayChange >= 0 ? "+" : ""}${money(data.dayChange)} ${data.dayLabel}`}</Text>
          </div>
          {data.gain ? (
            <div style={{ display: "flex", alignItems: "center", fontSize: 16, marginTop: 6 }}>
              <Text style={{ marginRight: 8 }}>Gain on cost</Text>
              <Tri up={data.gain.amount >= 0} size={16} />
              {`${money(Math.abs(data.gain.amount))} · ${Math.abs(data.gain.pct).toFixed(1)}%`}
            </div>
          ) : null}
        </div>
        <div style={{ display: "flex", flexDirection: "column", width: chartW }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Label>{`Past month`}</Label>
            <Change value={data.rangeChangePct} size={16} digits={1} />
          </div>
          <div style={{ display: "flex", marginTop: 6 }}>
            <Chart values={data.history} width={chartW} height={92} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 16, marginTop: 3 }}>
            {data.historyLabels.map((l) => (
              <Text key={l}>{l}</Text>
            ))}
          </div>
        </div>
      </div>

      {/* Where the money is */}
      <div style={{ display: "flex", flexDirection: "column", marginTop: 14 }}>
        <Allocation slices={slices} width={inner} />
      </div>

      {/* Every holding */}
      <div style={{ display: "flex", gap: COL_GAP, borderTop: `${HAIR}px solid ${INK}` }}>
        {cols.map((col, ci) => (
          <div key={ci} style={{ display: "flex", flexDirection: "column", width: colW }}>
            {col.map((h) => (
              <Holding key={h.symbol} h={h} width={colW} c={cols_} />
            ))}
            {ci === 1 && overflow ? (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: ROW_H, borderBottom: `${HAIR}px solid ${INK}`, fontSize: 16 }}>
                <Text>{`+${hidden.length} more`}</Text>
                <Text>{money(hidden.reduce((s, h) => s + h.value, 0))}</Text>
              </div>
            ) : null}
          </div>
        ))}
      </div>

      {/* Markets (or what needs you) | when */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 16, marginTop: "auto" }}>
        {data.alert ? (
          <Text style={{ fontWeight: 600 }}>{data.alert}</Text>
        ) : (
          <div style={{ display: "flex", gap: 18 }}>
            {markets.map((m) => (
              <div key={m.name} style={{ display: "flex", alignItems: "center" }}>
                <Text style={{ marginRight: 6 }}>{m.name}</Text>
                <Tri up={m.up} size={16} />
                {m.change.replace(/^[+−-]/, "")}
              </div>
            ))}
          </div>
        )}
        <Text>{`${data.note} · ${data.asOf}`}</Text>
      </div>
    </Page>
  );
}
