import { Change, HAIR, INK, Label, money, Page, patternDefs, seriesPath, Sparkline, Text, Tri, VRule } from "../components";
import type { PanelProfile } from "../profile";
import type { PortfolioData } from "../types";

const PAD_X = 40;
const GAP = 26;
const SIDE = 210;
const RANGES = ["1D", "1W", "1M", "YTD", "1Y"] as const;

function Chart({ values, width, height }: { values: number[]; width: number; height: number }) {
  const line = seriesPath(values, width, height - 8, 4);
  const grid = [0.25, 0.5, 0.75].map((f) => Math.round(height * f) + 0.5);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      {patternDefs()}
      {grid.map((y) => (
        <line key={y} x1={0} y1={y} x2={width} y2={y} stroke={INK} strokeWidth={1} strokeDasharray="1 4" />
      ))}
      <path d={`${line} L${width},${height} L0,${height} Z`} fill="url(#dots)" />
      <path d={line} fill="none" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      <rect x={0} y={height - 1} width={width} height={1} fill={INK} />
    </svg>
  );
}

export function PortfolioPage({ data, profile }: { data: PortfolioData; profile: PanelProfile }) {
  const leftW = profile.width - PAD_X * 2 - GAP * 2 - HAIR - SIDE;
  const holdings = data.holdings.slice(0, 8);
  const cols = [holdings.slice(0, 4), holdings.slice(4, 8)];

  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `22px ${PAD_X}px 12px` }}>
      <div style={{ display: "flex", gap: GAP }}>
        {/* Value + chart */}
        <div style={{ display: "flex", flexDirection: "column", width: leftW }}>
          <Label>Portfolio · all accounts</Label>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: 2 }}>
            <Text style={{ fontSize: 60, fontWeight: 400, lineHeight: 1, letterSpacing: -1 }}>{money(data.total)}</Text>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", paddingBottom: 4 }}>
              <Change value={data.dayChangePct} size={22} />
              <Text style={{ fontSize: 16 }}>{`${data.dayChange >= 0 ? "+" : ""}${money(data.dayChange)} ${data.dayLabel}`}</Text>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 16, marginTop: 6 }}>
            {RANGES.map((r) => (
              <Text key={r} style={r === data.range ? { borderBottom: `2px solid ${INK}`, fontWeight: 600 } : { borderBottom: "2px solid transparent" }}>
                {r}
              </Text>
            ))}
            <div style={{ display: "flex", alignItems: "center", marginLeft: "auto" }}>
              <Tri up={data.rangeChangePct >= 0} size={16} />
              {`${Math.abs(data.rangeChangePct).toFixed(1)}% this ${data.range === "1M" ? "month" : "period"}`}
            </div>
          </div>

          <div style={{ display: "flex", marginTop: 6 }}>
            <Chart values={data.history} width={leftW} height={data.headlines.length ? 56 : 100} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 16, marginTop: 2 }}>
            {data.historyLabels.map((l) => (
              <Text key={l}>{l}</Text>
            ))}
          </div>
          {/* PRD §7: 2 market headlines under the chart. */}
          {data.headlines.length ? (
            <div style={{ display: "flex", flexDirection: "column", marginTop: 6, paddingTop: 5, borderTop: `${HAIR}px solid ${INK}`, gap: 2 }}>
              {data.headlines.slice(0, 2).map((h) => (
                <Text key={h} style={{ display: "block", fontSize: 16, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {h}
                </Text>
              ))}
            </div>
          ) : null}
        </div>

        <VRule />

        {/* Markets */}
        <div style={{ display: "flex", flexDirection: "column", width: SIDE }}>
          <Label>Markets</Label>
          {data.markets.slice(0, 6).map((m) => (
            <div
              key={m.name}
              style={{ display: "flex", alignItems: "center", padding: "3px 0", borderBottom: `${HAIR}px solid ${INK}` }}
            >
              <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                <Text style={{ fontSize: 16, lineHeight: 1.15 }}>{m.name}</Text>
                <div style={{ display: "flex", alignItems: "center", fontSize: 15, lineHeight: 1.15 }}>
                  {`${m.value} · `}
                  <div style={{ display: "flex", alignItems: "center", marginLeft: 4 }}>
                    <Tri up={m.up} size={15} />
                    {m.change.replace(/^[+−-]/, "")}
                  </div>
                </div>
              </div>
              <Sparkline values={m.spark} width={52} height={22} />
            </div>
          ))}
        </div>
      </div>

      {/* Holdings */}
      <div style={{ display: "flex", gap: 36, marginTop: 10, borderTop: `${HAIR}px solid ${INK}` }}>
        {cols.map((col, ci) => (
          <div key={ci} style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            {col.map((h) => (
              <div
                key={h.symbol}
                style={{ display: "flex", alignItems: "center", padding: "4px 0", borderBottom: `${HAIR}px solid ${INK}` }}
              >
                <Text style={{ width: 62, fontSize: 16, fontWeight: 600 }}>{h.symbol}</Text>
                <Text style={{ display: "block", flex: 1, minWidth: 0, marginRight: 8, fontSize: 16, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
                  {h.name}
                </Text>
                <Text style={{ width: 84, fontSize: 16, justifyContent: "flex-end" }}>{money(h.value)}</Text>
                <Change value={h.changePct} size={16} digits={1} style={{ width: 66, justifyContent: "flex-end" }} />
              </div>
            ))}
          </div>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 16, marginTop: "auto", paddingTop: 4 }}>
        <Text>{data.note}</Text>
        <Text>{`Updated ${data.asOf}`}</Text>
      </div>
    </Page>
  );
}
