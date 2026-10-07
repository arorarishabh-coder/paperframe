import { HAIR, INK, Label, Page, PAPER, Text } from "../components";
import type { PanelProfile } from "../profile";
import { RoutineGlyph, type RoutineIcon } from "../routine-icons";
import { Cat, STORY_SW } from "../story/parts";
import type { RoutineData } from "../types";

/**
 * Kids' routine chart (2026-10-07): big picture steps a small child can follow, ticked from the
 * phone. A done step gets a solid star; when every step is done Plum cheers instead of the grid.
 */
const PAD_X = 28;

function Star({ size, filled }: { size: number; filled: boolean }) {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 4.2 : 10;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    return `${(12 + r * Math.cos(a)).toFixed(2)},${(12.5 + r * Math.sin(a)).toFixed(2)}`;
  }).join(" ");
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <polygon points={pts} fill={filled ? INK : PAPER} stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
    </svg>
  );
}

function StepCard({ icon, label, done, w, h, iconSize }: { icon: RoutineIcon; label: string; done: boolean; w: number; h: number; iconSize: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: w, height: h, border: `${done ? 3 : HAIR}px solid ${INK}`, borderRadius: 14, position: "relative" }}>
      <RoutineGlyph icon={icon} size={iconSize} />
      <Text style={{ fontSize: 20, marginTop: 8, textAlign: "center", justifyContent: "center", maxWidth: w - 12, lineHeight: 1.1 }}>{label}</Text>
      {done ? (
        <div style={{ display: "flex", position: "absolute", top: 6, right: 6 }}>
          <Star size={34} filled />
        </div>
      ) : null}
    </div>
  );
}

function Cheer({ message, width }: { message: string; width: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", flex: 1, gap: 28, width }}>
      <svg width={260} height={240} viewBox="120 40 160 150">
        <g fill="none" stroke={INK} strokeWidth={STORY_SW} strokeLinecap="round" strokeLinejoin="round">
          <path d="M126 160 H274" />
          {Cat({ x: 200, k: 1.15, eyes: "happy" })}
          <path d="M150 70 l-6 -6 M160 60 l-2 -8 M240 60 l2 -8 M250 70 l6 -6" />
        </g>
      </svg>
      <div style={{ display: "flex", flexDirection: "column", maxWidth: width - 320 }}>
        <Text style={{ fontSize: 46, fontWeight: 400, lineHeight: 1.1 }}>All done!</Text>
        <Text style={{ fontSize: 30, marginTop: 10, lineHeight: 1.2 }}>{message}</Text>
      </div>
    </div>
  );
}

/** One day of the week: full star (every step), outlined star with a dot (some), outline (none), dash (not a routine day). */
function DayStar({ label, state }: { label: string; state: "full" | "part" | "none" | "off" | "future" }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 34 }}>
      <Label size={13}>{label}</Label>
      {state === "off" ? (
        <div style={{ display: "flex", width: 14, height: 2, backgroundColor: INK, marginTop: 14, marginBottom: 12 }} />
      ) : state === "future" ? (
        <div style={{ display: "flex", width: 6, height: 6, borderRadius: 3, backgroundColor: INK, marginTop: 13, marginBottom: 11 }} />
      ) : (
        <div style={{ display: "flex", position: "relative", marginTop: 2 }}>
          <Star size={28} filled={state === "full"} />
          {state === "part" ? <div style={{ display: "flex", position: "absolute", left: 9, top: 10, width: 10, height: 10, borderRadius: 5, backgroundColor: INK }} /> : null}
        </div>
      )}
    </div>
  );
}

function Results({ data, inner }: { data: RoutineData; inner: number }) {
  const r = data.results!;
  const steps = data.steps.slice(0, 8);
  const done = steps.filter((s) => s.done).length;
  const allDone = done === steps.length;
  const gap = 10;
  const tileW = Math.floor((inner - gap * (steps.length - 1)) / steps.length);
  const title = data.child ? `${data.name} · ${data.child}` : data.name;
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, width: inner }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", paddingBottom: 12, borderBottom: `${HAIR}px solid ${INK}` }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <Label>{`${r.when} · ${done} of ${steps.length} steps`}</Label>
          <Text style={{ fontSize: title.length > 26 ? 26 : title.length > 18 ? 32 : 40, fontWeight: 400, lineHeight: 1.05, marginTop: 4, maxWidth: inner - 280 }}>{title}</Text>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
          <Label size={13}>This week</Label>
          <div style={{ display: "flex", marginTop: 4 }}>
            {r.week.map((d, i) => (
              <DayStar key={i} label={d.label} state={d.state} />
            ))}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", gap, marginTop: 14, width: inner }}>
        {steps.map((s, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "center", width: tileW, height: 96, border: `${s.done ? 3 : HAIR}px solid ${INK}`, borderRadius: 12, position: "relative" }}>
            <RoutineGlyph icon={s.icon} size={s.done ? 58 : 44} />
            {s.done ? (
              <div style={{ display: "flex", position: "absolute", top: 3, right: 3 }}>
                <Star size={24} filled />
              </div>
            ) : null}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", flex: 1, gap: 20, width: inner }}>
        <svg width={200} height={170} viewBox="125 50 150 120">
          <g fill="none" stroke={INK} strokeWidth={STORY_SW} strokeLinecap="round" strokeLinejoin="round">
            <path d="M130 160 H270" />
            {Cat({ x: 200, k: 1.05, eyes: "happy" })}
            {allDone ? <path d="M150 80 l-6 -6 M160 70 l-2 -8 M240 70 l2 -8 M250 80 l6 -6" /> : null}
          </g>
        </svg>
        <Text style={{ fontSize: 32, fontWeight: 400, lineHeight: 1.2, maxWidth: inner - 230 }}>{r.message}</Text>
      </div>
    </div>
  );
}

export function RoutinePage({ data, profile }: { data: RoutineData; profile: PanelProfile }) {
  const inner = profile.width - PAD_X * 2;
  const steps = data.steps.slice(0, 8);
  const done = steps.filter((s) => s.done).length;
  const allDone = steps.length > 0 && done === steps.length;
  const rows = steps.length > 4 ? 2 : 1;
  const cols = Math.ceil(steps.length / rows);
  const gap = 14;
  const gridH = 480 - 26 - 70 - 20 - 18;
  const cardW = Math.floor((inner - gap * (cols - 1)) / cols);
  const cardH = Math.floor((gridH - gap * (rows - 1)) / rows);
  const iconSize = rows === 1 ? Math.min(140, cardW - 40) : Math.min(96, cardH - 60);
  const title = data.child ? `${data.name} · ${data.child}` : data.name;

  if (data.results)
    return (
      <Page width={profile.width} height={profile.height} style={{ padding: `22px ${PAD_X}px 14px` }}>
        <Results data={data} inner={inner} />
      </Page>
    );
  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `22px ${PAD_X}px 18px` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 12, borderBottom: `${HAIR}px solid ${INK}` }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <Label>{data.window}</Label>
          <Text style={{ fontSize: title.length > 26 ? 26 : title.length > 18 ? 32 : 40, fontWeight: 400, lineHeight: 1.05, marginTop: 4, maxWidth: inner - 260 }}>{title}</Text>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
          <div style={{ display: "flex", gap: 3 }}>
            {steps.map((s, i) => (
              <Star key={i} size={26} filled={s.done} />
            ))}
          </div>
          <Text style={{ fontSize: 18, marginTop: 6 }}>{`${done} of ${steps.length} done`}</Text>
        </div>
      </div>
      {allDone ? (
        <Cheer message={data.cheer} width={inner} />
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap, marginTop: 18, width: inner }}>
          {steps.map((s, i) => (
            <StepCard key={i} icon={s.icon} label={s.label} done={s.done} w={cardW} h={cardH} iconSize={iconSize} />
          ))}
        </div>
      )}
    </Page>
  );
}
