import { deg, HAIR, HRule, Icon, INK, Label, Page, Text } from "../components";
import { WeatherCat } from "../weather-cat";

/** PRD §5 sparkline: 1px bars every 3px tracing temperature across the hourly columns. */
function Comb({ temps, width, height }: { temps: number[]; width: number; height: number }) {
  if (temps.length < 2) return <div style={{ display: "flex", height }} />;
  const lo = Math.min(...temps);
  const span = Math.max(Math.max(...temps) - lo, 1);
  const col = width / temps.length;
  const at = (x: number) => {
    const f = Math.min(Math.max(x / col - 0.5, 0), temps.length - 1);
    const i = Math.floor(f);
    const j = Math.min(i + 1, temps.length - 1);
    return temps[i] + (temps[j] - temps[i]) * (f - i);
  };
  const bars = [];
  for (let x = 1; x < width; x += 3) {
    const h = Math.round(3 + ((at(x) - lo) / span) * (height - 3));
    bars.push(<rect key={x} x={x} y={height - h} width={1} height={h} fill={INK} />);
  }
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} shapeRendering="crispEdges">
      {bars}
    </svg>
  );
}
import type { PanelProfile } from "../profile";
import type { WeatherData } from "../types";
import { describeWeather } from "../weather-codes";

export function WeatherPage({ data, profile }: { data: WeatherData; profile: PanelProfile }) {
  const now = describeWeather(data.current.code, data.current.isDay);
  const c = data.current;
  const hourly = data.hourly.slice(0, 8);

  return (
    <Page width={profile.width} height={profile.height} style={{ padding: "18px 40px 12px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 24 }}>
        <Text style={{ display: "block", flex: 1, minWidth: 0, fontSize: 20, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {data.city}
        </Text>
        {/* Render time, labelled: weather has no live clock, so a bare time would read as "now". */}
        <Text style={{ flexShrink: 0, fontSize: 16, whiteSpace: "nowrap" }}>
          {`${data.clock.shortDate} · Updated ${data.clock.time} ${data.clock.ampm}`}
        </Text>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 36, marginTop: 6 }}>
        {data.art === "icon" ? <Icon name={now.icon} width={120} stroke={2.5} /> : <WeatherCat icon={now.icon} width={128} isDay={c.isDay} />}
        <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 80, fontWeight: 300, lineHeight: 0.85, letterSpacing: -3 }}>{deg(c.temp)}</Text>
          <Text style={{ display: "block", fontSize: 22, fontStyle: "italic", fontWeight: 400, marginTop: 6, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {data.outlook}
          </Text>
          <Text style={{ fontSize: 16, marginTop: 4 }}>
            {`High ${deg(c.hi)} · Low ${deg(c.lo)} · Feels like ${deg(c.feelsLike)}`}
          </Text>
        </div>
      </div>

      <HRule mt={10} mb={6} />
      <div style={{ display: "flex" }}>
        {hourly.map((h, i) => (
          <div key={i} style={{ display: "flex", flex: 1, flexDirection: "column", alignItems: "center", gap: 2 }}>
            <Text style={{ fontSize: 16 }}>{h.label}</Text>
            <Icon name={describeWeather(h.code, h.isDay).icon} width={26} stroke={1.5} />
            <Text style={{ fontSize: 19 }}>{deg(h.temp)}</Text>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", marginTop: 3 }}>
        <Comb temps={hourly.map((h) => h.temp)} width={profile.width - 80} height={11} />
      </div>

      <HRule mt={6} mb={6} />
      <div style={{ display: "flex" }}>
        {data.daily.slice(0, 7).map((d, i) => (
          <div
            key={i}
            style={{
              display: "flex",
              flex: 1,
              flexDirection: "column",
              alignItems: "center",
              gap: 2,
              borderLeft: i ? `${HAIR}px solid ${INK}` : "none",
            }}
          >
            <Label size={13}>{d.day}</Label>
            <Icon name={describeWeather(d.code).icon} width={26} stroke={1.5} />
            <div style={{ display: "flex", gap: 7, fontSize: 19 }}>
              <Text style={{ fontWeight: 600 }}>{deg(d.hi)}</Text>
              <Text>{deg(d.lo)}</Text>
            </div>
            {/* PRD §5 precip %. Row height is reserved so columns stay aligned when it's dry. */}
            <Text style={{ fontSize: 16, height: 20, lineHeight: 1.2 }}>{d.precip >= 10 ? `${Math.round(d.precip)}% rain` : ""}</Text>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", marginTop: "auto", borderTop: `${HAIR}px solid ${INK}`, paddingTop: 8 }}>
        {data.details.slice(0, 5).map((x) => (
          <div key={x.label} style={{ display: "flex", flex: 1, flexDirection: "column", alignItems: "center", gap: 1 }}>
            <Label size={13}>{x.label}</Label>
            <Text style={{ fontSize: 19 }}>{x.value}</Text>
          </div>
        ))}
      </div>
    </Page>
  );
}
