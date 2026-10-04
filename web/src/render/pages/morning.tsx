import { deg, fitWords, HAIR, HRule, Icon, INK, Label, Page, Text, VRule, wrapLines } from "../components";
import type { PanelProfile } from "../profile";
import type { MorningData } from "../types";
import { describeWeather } from "../weather-codes";

const PAD_X = 36;

/** Notes are up to 140 characters: shorter ones get bigger type, long ones still fit whole. */
const noteSize = (body: string) => (body.length <= 60 ? 20 : body.length <= 100 ? 18 : 16);
const GAP = 28;
const COL_HEIGHT = 350;

/** Height the note block takes at the bottom of the right column (rule, label, body, byline). */
function noteHeight(note: NonNullable<MorningData["note"]>) {
  const size = noteSize(note.body);
  return 8 + 20 + wrapLines(note.body, Math.floor((36 * 16) / size)) * size * 1.3 + 6 + wrapLines(`${note.byline}`, 34) * 21 + 14;
}

/** Today's events that fit above the note (titles up to 3 lines), and how many didn't. */
function fitToday(today: MorningData["today"], note: MorningData["note"]) {
  const budget = COL_HEIGHT - (note ? noteHeight(note) : 0) - 20 - 24; // label, "and N more"
  const shown: MorningData["today"] = [];
  let used = 0;
  for (const e of today) {
    const h = Math.min(3, wrapLines(e.title, 22)) * 22 + 7;
    if (used + h > budget) break;
    shown.push(e);
    used += h;
  }
  return { shown, more: today.length - shown.length };
}

/**
 * 7.6 Morning briefing (5–9 AM): today's weather and drive times on the left; the top story and the
 * newest note on the right. Every block is optional; missing ones simply aren't drawn.
 */
export function MorningPage({ data, profile }: { data: MorningData; profile: PanelProfile }) {
  const colW = (profile.width - PAD_X * 2 - GAP * 2 - HAIR) / 2;
  const w = data.weather;
  const cond = w ? describeWeather(w.code, w.isDay) : null;
  const today = fitToday(data.today, data.note);

  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `26px ${PAD_X}px 22px` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${HAIR}px solid ${INK}`, paddingBottom: 10 }}>
        <Text style={{ fontSize: 42, fontWeight: 400, lineHeight: 1 }}>Good morning</Text>
        <Text style={{ fontSize: 16 }}>{data.clock.shortDate}</Text>
      </div>

      <div style={{ display: "flex", flex: 1, gap: GAP, marginTop: 16 }}>
        {/* Left: weather + commute */}
        <div style={{ display: "flex", flexDirection: "column", width: colW }}>
          {w && cond ? (
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <Icon name={cond.icon} width={data.sleep ? 56 : 72} stroke={2} />
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <Text style={{ fontSize: data.sleep ? 44 : 52, fontWeight: 400, lineHeight: 1 }}>{deg(w.temp)}</Text>
                  <Text style={{ fontSize: 16, marginTop: 2 }}>{`High ${deg(w.hi)} · Low ${deg(w.lo)}`}</Text>
                </div>
              </div>
              {data.outlook ? (
                <Text style={{ display: "block", fontSize: 21, fontStyle: "italic", fontWeight: 400, marginTop: data.sleep ? 6 : 10, lineHeight: 1.2, lineClamp: 2 }}>{data.outlook}</Text>
              ) : null}
            </div>
          ) : (
            <Text style={{ fontSize: 17 }}>Set your city in the app to see the weather here.</Text>
          )}

          {data.sleep ? (
            <div style={{ display: "flex", flexDirection: "column", marginTop: 10 }}>
              <Text style={{ fontSize: 20, fontWeight: 600 }}>{data.sleep.asleep}</Text>
              <Text style={{ display: "block", fontSize: 16, marginTop: 2, lineClamp: 2 }}>{data.sleep.detail}</Text>
            </div>
          ) : null}

          {data.commute.length ? (
            <div style={{ display: "flex", flexDirection: "column", marginTop: "auto" }}>
              <HRule mb={8} />
              <Label>Drive times</Label>
              {data.commute.slice(0, 3).map((c, i) => (
                <div key={i} style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginTop: data.sleep ? 3 : 6, gap: 12 }}>
                  <Text style={{ display: "block", fontSize: 18, minWidth: 0, flex: 1, lineHeight: 1.2, wordBreak: "break-word" }}>{c.label}</Text>
                  <Text style={{ fontSize: 18, fontWeight: 600, flexShrink: 0 }}>{`${c.minutes} min${c.minutes - c.typical >= 3 ? ` (+${c.minutes - c.typical})` : ""}`}</Text>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <VRule />

        {/* Right: top story + newest note */}
        <div style={{ display: "flex", flexDirection: "column", width: colW }}>
          {data.today.length ? (
            <div style={{ display: "flex", flexDirection: "column" }}>
              <Label>Today</Label>
              {today.shown.map((e, i) => (
                <div key={i} style={{ display: "flex", gap: 10, marginTop: 7 }}>
                  <Text style={{ width: 82, flexShrink: 0, fontSize: 17, fontWeight: 600 }}>{e.time}</Text>
                  <Text style={{ display: "block", flex: 1, minWidth: 0, fontSize: 18, lineHeight: 1.2, lineClamp: 3, wordBreak: "break-word" }}>{fitWords(e.title, 22, 3)}</Text>
                </div>
              ))}
              {today.more ? <Text style={{ fontSize: 16, marginTop: 6 }}>{`and ${today.more} more`}</Text> : null}
            </div>
          ) : data.story ? (
            <div style={{ display: "flex", flexDirection: "column" }}>
              <Label>Top story</Label>
              <Text style={{ display: "block", fontSize: 23, fontWeight: 600, lineHeight: 1.2, marginTop: 6, lineClamp: 2 }}>{data.story.title}</Text>
              <Text style={{ display: "block", fontSize: 16, lineHeight: 1.35, marginTop: 6, lineClamp: data.note ? 4 : 6 }}>{data.story.body}</Text>
            </div>
          ) : null}
          {data.note ? (
            <div style={{ display: "flex", flexDirection: "column", marginTop: "auto" }}>
              <HRule mb={8} />
              <Label>Note</Label>
              <Text style={{ display: "block", fontSize: noteSize(data.note.body), lineHeight: 1.25, marginTop: 6, lineClamp: 6 }}>{data.note.body}</Text>
              <Text style={{ display: "block", fontSize: 16, marginTop: 6, lineClamp: 2 }}>{data.note.byline}</Text>
            </div>
          ) : null}
        </div>
      </div>
    </Page>
  );
}
