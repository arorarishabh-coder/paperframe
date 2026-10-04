import { deg, HAIR, HRule, Icon, INK, Label, Page, Text, VRule } from "../components";
import type { PanelProfile } from "../profile";
import type { MorningData } from "../types";
import { describeWeather } from "../weather-codes";

const PAD_X = 36;

/** Notes are up to 140 characters: shorter ones get bigger type, long ones still fit whole. */
const noteSize = (body: string) => (body.length <= 60 ? 20 : body.length <= 100 ? 18 : 16);
const GAP = 28;

/**
 * 7.6 Morning briefing (5–9 AM): today's weather and drive times on the left; the top story and the
 * newest note on the right. Every block is optional; missing ones simply aren't drawn.
 */
export function MorningPage({ data, profile }: { data: MorningData; profile: PanelProfile }) {
  const colW = (profile.width - PAD_X * 2 - GAP * 2 - HAIR) / 2;
  const w = data.weather;
  const cond = w ? describeWeather(w.code, w.isDay) : null;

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
          {data.story ? (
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
