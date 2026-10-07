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

/** The moon as it looks tonight: lit part white, dark part solid (1-bit), with an outline. */
function Moon({ phase, size }: { phase: number; size: number }) {
  const r = 9;
  const c = 10;
  // The terminator is an ellipse whose x-radius goes r → 0 → r through each half of the month.
  const k = Math.cos(phase * 2 * Math.PI) * r; // + : crescent side dark, − : gibbous
  const waxing = phase < 0.5;
  const lit = waxing
    ? `M${c} ${c - r} A${r} ${r} 0 0 1 ${c} ${c + r} A${Math.abs(k)} ${r} 0 0 ${k > 0 ? 0 : 1} ${c} ${c - r} Z`
    : `M${c} ${c - r} A${r} ${r} 0 0 0 ${c} ${c + r} A${Math.abs(k)} ${r} 0 0 ${k > 0 ? 1 : 0} ${c} ${c - r} Z`;
  return (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <circle cx={c} cy={c} r={r} fill={INK} />
      <path d={lit} fill="#fff" />
      <circle cx={c} cy={c} r={r} fill="none" stroke={INK} strokeWidth={1.3} />
    </svg>
  );
}

/** "↑7:21 ↓7:07" with drawn arrows (no font glyphs). */
function SunTimes({ value }: { value: string }) {
  const [rise, set] = value.split(" · ");
  const arrow = (up: boolean) => (
    <svg width={9} height={11} viewBox="0 0 9 11">
      <path d={up ? "M4.5 1 L8 5.5 H5.6 V10 H3.4 V5.5 H1 Z" : "M4.5 10 L8 5.5 H5.6 V1 H3.4 V5.5 H1 Z"} fill={INK} />
    </svg>
  );
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
      {arrow(true)}
      {rise}
      <div style={{ display: "flex", width: 4 }} />
      {arrow(false)}
      {set}
    </div>
  );
}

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
        {data.details.slice(0, 7).map((x) => (
          <div key={x.label} style={{ display: "flex", flex: 1, flexDirection: "column", alignItems: "center", gap: 1 }}>
            <Label size={13}>{x.label}</Label>
            <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: data.details.length > 5 ? 17 : 19 }}>
              {x.moon != null ? <Moon phase={x.moon} size={22} /> : null}
              {x.sun ? <SunTimes value={x.value} /> : x.value}
            </div>
          </div>
        ))}
      </div>
    </Page>
  );
}
