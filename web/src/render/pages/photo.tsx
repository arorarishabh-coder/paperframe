/* eslint-disable @next/next/no-img-element -- satori renders plain <img>, next/image does not apply */
import { deg, Heart, HRule, Icon, Page, Text, VRule } from "../components";
import type { PanelProfile } from "../profile";
import type { Clock, Now } from "../types";
import { describeWeather } from "../weather-codes";

const SIDEBAR = 220;

/** Photo fills everything left of the sidebar. */
export function photoBox(profile: PanelProfile) {
  return { width: profile.width - SIDEBAR - 1, height: profile.height };
}

/** Longer lines step down in size so the narrow column never overflows. */
function captionSize(caption: string) {
  if (caption.length <= 32) return 24;
  if (caption.length <= 60) return 21;
  if (caption.length <= 90) return 18;
  return 16;
}

export function PhotoPage({
  imageUri,
  caption,
  clock,
  weather,
  profile,
}: {
  imageUri: string; // pre-dithered to photoBox()
  caption: string;
  clock: Clock;
  weather: Now | null;
  profile: PanelProfile;
}) {
  const box = photoBox(profile);
  const cond = weather ? describeWeather(weather.code, weather.isDay) : null;

  return (
    <Page width={profile.width} height={profile.height} style={{ flexDirection: "row" }}>
      <img alt="" src={imageUri} width={box.width} height={box.height} style={{ display: "flex" }} />
      <VRule />
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: SIDEBAR, padding: "32px 20px 28px", textAlign: "center" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
          <Text style={{ fontSize: 56, fontWeight: 500, lineHeight: 1, letterSpacing: -1 }}>{clock.time}</Text>
          <Text style={{ fontSize: 17 }}>{clock.ampm}</Text>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: 18, fontWeight: 500, lineHeight: 1.35, marginTop: 8, whiteSpace: "nowrap" }}>
          <Text>{clock.date}</Text>
          <Text>{clock.weekday}</Text>
        </div>

        <div style={{ display: "flex", width: "100%", flexDirection: "column" }}>
          <HRule mt={22} mb={22} />
        </div>

        <Text style={{ display: "block", width: "100%", fontSize: captionSize(caption), lineHeight: 1.3, textAlign: "center", lineClamp: 6 }}>
          {caption}
        </Text>
        <div style={{ display: "flex", marginTop: 14 }}>
          <Heart width={18} />
        </div>

        {/* QA-80: the bottom rule only frames the weather; without weather there's nothing under it. */}
        {weather && cond ? (
          <div style={{ display: "flex", width: "100%", flexDirection: "column", marginTop: "auto" }}>
            <HRule mb={18} />
          </div>
        ) : null}
        {weather && cond ? (
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Icon name={cond.icon} width={46} stroke={1.75} />
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
            <Text style={{ fontSize: 28, lineHeight: 1 }}>{deg(weather.temp)}</Text>
            <Text style={{ fontSize: 16, whiteSpace: "nowrap" }}>{cond.label}</Text>
          </div>
        </div>
        ) : null}
      </div>
    </Page>
  );
}
