import { Change, deg, HRule, Icon, INK, Label, money, Page, PAPER, Text, VRule } from "../components";
import type { PanelProfile } from "../profile";
import type { HomeData } from "../types";
import { describeWeather } from "../weather-codes";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function Calendar({ year, month, today, width }: { year: number; month: number; today: number; width: number }) {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  const col = width / 7;
  const rowH = weeks.length > 5 ? 22 : 25;

  return (
    <div style={{ display: "flex", flexDirection: "column", marginTop: 8 }}>
      <div style={{ display: "flex" }}>
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
          <Text key={i} style={{ width: col, justifyContent: "center", fontSize: 14 }}>
            {d}
          </Text>
        ))}
      </div>
      {weeks.map((week, w) => (
        <div key={w} style={{ display: "flex", height: rowH, alignItems: "center", marginTop: 2 }}>
          {week.map((d, i) => (
            <div key={i} style={{ display: "flex", width: col, justifyContent: "center" }}>
              <div
                style={{
                  display: "flex",
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 16,
                  fontWeight: d === today ? 600 : 500,
                  backgroundColor: d === today ? INK : PAPER,
                  color: d === today ? PAPER : INK,
                }}
              >
                {d ? String(d) : ""}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Gentle prompt where a section has no data yet (upright: small italics break up in 1-bit). */
function Hint({ children }: { children: string }) {
  return <Text style={{ display: "block", fontSize: 16, lineHeight: 1.4, marginTop: 6 }}>{children}</Text>;
}

export function HomePage({ data, profile }: { data: HomeData; profile: PanelProfile }) {
  const padX = 40;
  const gap = 32;
  const colW = (profile.width - padX * 2 - gap * 2 - 1) / 2;
  const w = data.weather;
  const cond = w ? describeWeather(w.code, w.isDay) : null;

  return (
    <Page width={profile.width} height={profile.height} style={{ flexDirection: "row", padding: `32px ${padX}px`, gap }}>
      {/* Left: clock + calendar */}
      <div style={{ display: "flex", flexDirection: "column", width: colW }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
          <Text style={{ fontSize: 104, fontWeight: 500, lineHeight: 0.9, letterSpacing: -3 }}>{data.clock.time}</Text>
          <Text style={{ fontSize: 24 }}>{data.clock.ampm}</Text>
        </div>
        <HRule mt={18} mb={12} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: 20, lineHeight: 1.3 }}>
          <Text>{data.clock.date}</Text>
          <Text>{data.clock.weekday}</Text>
        </div>
        <HRule mt={12} mb={12} />
        <Label size={13} style={{ justifyContent: "center" }}>{`${MONTHS[data.month.month]} ${data.month.year}`}</Label>
        <Calendar {...data.month} width={colW} />
      </div>

      <VRule />

      {/* Right: weather, portfolio, top story */}
      <div style={{ display: "flex", flexDirection: "column", width: colW }}>
        {w && cond ? (
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <Icon name={cond.icon} width={80} stroke={2} />
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <Text style={{ fontSize: 52, fontWeight: 400, lineHeight: 1 }}>{`${deg(w.temp)}${w.unit}`}</Text>
              <Text style={{ fontSize: 16 }}>{`${cond.label} · H ${deg(w.hi)} L ${deg(w.lo)}`}</Text>
            </div>
          </div>
        ) : (
          <Hint>Set your city in the Paperframe app to see the weather here.</Hint>
        )}

        <HRule mt={18} mb={12} />
        <Label>Portfolio</Label>
        {data.portfolio ? (
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: 2 }}>
            <Text style={{ fontSize: 44, fontWeight: 400, lineHeight: 1.05 }}>{money(data.portfolio.total)}</Text>
            <Change value={data.portfolio.changePct} size={19} style={{ paddingBottom: 8 }} />
          </div>
        ) : (
          <Hint>Add holdings in the app to see your total here.</Hint>
        )}
        <div style={{ display: "flex", marginTop: 8 }}>
          {data.markets.slice(0, 3).map((m) => (
            <div key={m.name} style={{ display: "flex", flexDirection: "column", flex: 1, gap: 1 }}>
              <Label size={13}>{m.name}</Label>
              <Change value={m.changePct} size={16} />
            </div>
          ))}
        </div>

        <HRule mt={14} mb={12} />
        <Label>Top story</Label>
        {data.topStory ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <Text style={{ display: "block", fontSize: 24, lineHeight: 1.2, marginTop: 6, lineClamp: 3 }}>{data.topStory.title}</Text>
            <Text style={{ display: "block", fontSize: 16, lineHeight: 1.4, marginTop: 8, lineClamp: 3 }}>
              {data.topStory.dek}
            </Text>
          </div>
        ) : (
          <Hint>Headlines arrive with the next news update.</Hint>
        )}
      </div>
    </Page>
  );
}
