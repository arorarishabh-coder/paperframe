import { fitWords, HAIR, INK, Label, Page, PAPER, Text, textWidth, wrapLines } from "../components";
import type { PanelProfile } from "../profile";
import type { SkyData } from "../types";

const PAD = 36;
const D = 330; // the sky dome
const TOP = 96;
const R = D / 2;
const CX = PAD + R;
const CY = TOP + R;
const COL = PAD + D + 34; // right column

const heightWords = (alt: number) => (alt >= 60 ? "high overhead" : alt >= 30 ? "halfway up" : alt >= 12 ? "low" : "very low");

/** Where an object sits on the dome: overhead in the middle, the horizon at the rim; north up, east on the left (as when you look up). */
export function domeXY(az: number, alt: number) {
  const r = (R * (90 - Math.max(0, Math.min(90, alt)))) / 90;
  const a = (az * Math.PI) / 180;
  return { x: CX - r * Math.sin(a), y: CY - r * Math.cos(a) };
}

/** The Moon's lit shape (northern hemisphere: lit on the right while waxing). Dark side in dots. */
export function MoonIcon({ lit, waxing, size }: { lit: number; waxing: boolean; size: number }) {
  const r = size / 2 - 1;
  const c = size / 2;
  const f = Math.max(0, Math.min(1, lit / 100));
  const rx = Math.abs(1 - 2 * f) * r;
  // Outer edge on the lit side, then back along the terminator (an ellipse).
  const outer = waxing ? 1 : 0;
  const inner = f > 0.5 ? outer : 1 - outer;
  const d = `M ${c} ${c - r} A ${r} ${r} 0 0 ${outer} ${c} ${c + r} A ${rx} ${r} 0 0 ${inner} ${c} ${c - r} Z`;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <defs>
        <pattern id="moondots" width="3" height="3" patternUnits="userSpaceOnUse">
          <rect x="0" y="0" width="1.5" height="1.5" fill={INK} />
        </pattern>
      </defs>
      <circle cx={c} cy={c} r={r} fill="url(#moondots)" stroke={INK} strokeWidth={1.5} />
      {f > 0.02 ? <path d={d} fill={PAPER} stroke={INK} strokeWidth={1} /> : null}
      <circle cx={c} cy={c} r={r} fill="none" stroke={INK} strokeWidth={1.5} />
    </svg>
  );
}

type Box = { x: number; y: number; w: number; h: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Label positions on the dome that don't collide with each other or the markers (right, left, below, above). */
export function placeLabels(objs: SkyData["objects"]) {
  const placed: Box[] = objs.map((o) => {
    const { x, y } = domeXY(o.az, o.alt);
    const m = o.kind === "moon" ? 12 : 7;
    return { x: x - m, y: y - m, w: m * 2, h: m * 2 };
  });
  // The compass letters N, S, E, W.
  placed.push({ x: CX - 10, y: TOP - 22, w: 20, h: 18 }, { x: CX - 10, y: TOP + D, w: 20, h: 20 }, { x: PAD - 18, y: CY - 11, w: 18, h: 20 }, { x: PAD + D + 2, y: CY - 11, w: 20, h: 20 });
  return objs.map((o) => {
    const { x, y } = domeXY(o.az, o.alt);
    const size = o.kind === "star" ? 16 : 18;
    const w = textWidth(o.name) * size * 0.56 + 4;
    const h = size * 1.25;
    const gap = o.kind === "moon" ? 15 : o.kind === "planet" ? 13 : 8;
    const tries: Box[] = [
      { x: x + gap, y: y - h / 2, w, h },
      { x: x - gap - w, y: y - h / 2, w, h },
      { x: x - w / 2, y: y + gap, w, h },
      { x: x - w / 2, y: y - gap - h, w, h },
      { x: x + gap - 2, y: y + 2, w, h },
      { x: x + gap - 2, y: y - h - 2, w, h },
      { x: x - gap - w + 2, y: y + 2, w, h },
      { x: x - gap - w + 2, y: y - h - 2, w, h },
    ];
    const inFrame = (b: Box) => b.x >= 4 && b.x + b.w <= COL - 8 && b.y >= TOP - 22 && b.y + b.h <= 476;
    const box = tries.find((b) => inFrame(b) && !placed.some((p) => overlaps(p, b))) ?? null;
    if (box) placed.push(box);
    return box ? { ...box, size } : null;
  });
}

/** "Look for" lines: planets first (brightest news), then bright stars, highest first. */
export function lookFor(objs: SkyData["objects"], max = 6) {
  return [...objs.filter((o) => o.kind === "planet"), ...objs.filter((o) => o.kind === "star")].slice(0, max);
}

/** Night sky tonight: a dome of what's up at `at`, the Moon, sunset and darkness, and any shower or eclipse. */
export function SkyPage({ data, profile }: { data: SkyData; profile: PanelProfile }) {
  const labels = placeLabels(data.objects);
  const right = profile.width - PAD - COL;
  const eventLines = data.event ? wrapLines(data.event, right / (16 * 0.55)) : 0;
  // Rows that fit between the Moon block and the event at the foot (each row ~30px).
  const COLUMN_H = 470 - (TOP - 12);
  const fixed = 50 + 78 + 44 + (data.event ? eventLines * 21 + 24 : 0);
  const list = lookFor(data.objects, Math.max(0, Math.min(7, Math.floor((COLUMN_H - fixed) / 34))));
  const moonLine = data.moon.up ? (data.moon.set ? `Up now, sets ${data.moon.set}` : "Up all night") : data.moon.rise ? `Rises ${data.moon.rise}` : "Not up tonight";
  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `26px ${PAD}px 20px`, position: "relative" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${HAIR}px solid ${INK}`, paddingBottom: 10 }}>
        <Label size={14}>Night sky tonight</Label>
        <Text style={{ fontSize: 16 }}>{`${data.place} · ${data.at} · ${data.clock.shortDate}`}</Text>
      </div>

      {/* The dome: rim = horizon, rings at 30° and 60° up. */}
      <div style={{ position: "absolute", left: PAD, top: TOP, width: D, height: D, display: "flex" }}>
        <svg width={D} height={D} viewBox={`0 0 ${D} ${D}`}>
          <circle cx={R} cy={R} r={R - 1} fill="none" stroke={INK} strokeWidth={1.5} />
          <circle cx={R} cy={R} r={(R * 60) / 90} fill="none" stroke={INK} strokeWidth={1} strokeDasharray="2 5" />
          <circle cx={R} cy={R} r={(R * 30) / 90} fill="none" stroke={INK} strokeWidth={1} strokeDasharray="2 5" />
          <line x1={R} y1={6} x2={R} y2={D - 6} stroke={INK} strokeWidth={1} strokeDasharray="1 6" />
          <line x1={6} y1={R} x2={D - 6} y2={R} stroke={INK} strokeWidth={1} strokeDasharray="1 6" />
          {data.objects
            .filter((o) => o.kind !== "moon")
            .map((o, i) => {
              const { x, y } = domeXY(o.az, o.alt);
              return o.kind === "planet" ? (
                <g key={i}>
                  <circle cx={x - PAD} cy={y - TOP} r={6.5} fill={INK} />
                  <circle cx={x - PAD} cy={y - TOP} r={9.5} fill="none" stroke={INK} strokeWidth={1} />
                </g>
              ) : (
                <circle key={i} cx={x - PAD} cy={y - TOP} r={3.5} fill={INK} />
              );
            })}
        </svg>
      </div>
      {data.objects
        .filter((o) => o.kind === "moon")
        .map((o, i) => {
          const { x, y } = domeXY(o.az, o.alt);
          return (
            <div key={`m${i}`} style={{ position: "absolute", left: x - 12, top: y - 12, width: 24, height: 24, display: "flex" }}>
              <MoonIcon lit={data.moon.lit} waxing={data.moon.waxing} size={24} />
            </div>
          );
        })}
      {labels.map((b, i) =>
        b ? (
          <div key={`l${i}`} style={{ position: "absolute", left: b.x, top: b.y, display: "flex" }}>
            <Text style={{ fontSize: b.size, lineHeight: 1.25, fontWeight: 500 }}>{data.objects[i].name}</Text>
          </div>
        ) : null,
      )}
      {/* Compass: looking up, east is on the left. */}
      <div style={{ position: "absolute", left: CX - 6, top: TOP - 20, display: "flex" }}><Label size={13}>N</Label></div>
      <div style={{ position: "absolute", left: CX - 5, top: TOP + D + 3, display: "flex" }}><Label size={13}>S</Label></div>
      <div style={{ position: "absolute", left: PAD - 16, top: CY - 9, display: "flex" }}><Label size={13}>E</Label></div>
      <div style={{ position: "absolute", left: PAD + D + 5, top: CY - 9, display: "flex" }}><Label size={13}>W</Label></div>

      {/* The right column. */}
      <div style={{ position: "absolute", left: COL, top: TOP - 12, width: right, height: COLUMN_H, display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex" }}>
          <div style={{ display: "flex", flexDirection: "column", width: right / 2 }}>
            <Label size={13}>Sunset</Label>
            <Text style={{ fontSize: 24, fontWeight: 400, marginTop: 2 }}>{data.sunset}</Text>
          </div>
          {data.dark ? (
            <div style={{ display: "flex", flexDirection: "column" }}>
              <Label size={13}>Fully dark</Label>
              <Text style={{ fontSize: 24, fontWeight: 400, marginTop: 2 }}>{data.dark}</Text>
            </div>
          ) : null}
        </div>
        <div style={{ display: "flex", alignItems: "center", marginTop: 16, borderTop: `${HAIR}px solid ${INK}`, paddingTop: 12 }}>
          <MoonIcon lit={data.moon.lit} waxing={data.moon.waxing} size={46} />
          <div style={{ display: "flex", flexDirection: "column", marginLeft: 14 }}>
            <Text style={{ fontSize: 20, fontWeight: 500 }}>{`${data.moon.phase} · ${data.moon.lit}% lit`}</Text>
            <Text style={{ fontSize: 16, marginTop: 2 }}>{moonLine}</Text>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 14, borderTop: `${HAIR}px solid ${INK}`, paddingTop: 10 }}>
          <Label size={13}>{`Look for at ${data.at}`}</Label>
          {list.length ? (
            list.map((o, i) => (
              <div key={i} style={{ display: "flex", alignItems: "baseline", marginTop: 6 }}>
                <Text style={{ fontSize: o.kind === "planet" ? 20 : 18, fontWeight: 500 }}>{o.name}</Text>
                <Text style={{ fontSize: 16, marginLeft: 8 }}>{fitWords(`${o.dir}, ${heightWords(o.alt)}`, Math.floor((right - textWidth(o.name) * 11) / 9), 1)}</Text>
              </div>
            ))
          ) : (
            <Text style={{ fontSize: 16, marginTop: 6 }}>No planets or bright stars well above the horizon</Text>
          )}
        </div>
        <div style={{ flexGrow: 1, display: "flex" }} />
        {data.event ? (
          <div style={{ width: right, display: "flex", borderTop: `${HAIR}px solid ${INK}`, paddingTop: 8 }}>
            <Text style={{ fontSize: 16, lineHeight: 1.3, width: right }}>{data.event}</Text>
          </div>
        ) : null}
      </div>
    </Page>
  );
}
