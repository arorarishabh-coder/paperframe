import { createHash } from "node:crypto";
import type { ReactElement } from "react";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { getFonts } from "./fonts";
import { pngDataUri, prepareImage, toPanelLevels } from "./dither";
import { DEFAULT_PROFILE, type PanelProfile } from "./profile";
import type { AgendaData, DayData, WorldData, WordData, MedsData, IdiomData, HistoryData, PoemData, SkyData, CommuteData, HomeData, MorningData, NewsData, NotesData, PhotoData, PortfolioData, RemindersData, RoutineData, SportsData, StoryData, WeatherData, EventsData } from "./types";
import { StoryPage } from "./pages/story";
import { RoutinePage } from "./pages/routine";
import { SportsPage } from "./pages/sports";
import { EventsPage } from "./pages/events";
import { HomePage } from "./pages/home";
import { WeatherPage } from "./pages/weather";
import { PhotoPage, photoBox } from "./pages/photo";
import { PortfolioPage } from "./pages/portfolio";
import { NewsPage, newsImageBox } from "./pages/news";
import { NotesPage } from "./pages/notes";
import { CommutePage } from "./pages/commute";
import { MorningPage } from "./pages/morning";
import { RemindersPage } from "./pages/reminders";
import { AgendaPage } from "./pages/agenda";
import { DayPage } from "./pages/day";
import { WorldPage } from "./pages/world";
import { WordPage } from "./pages/word";
import { MedsPage } from "./pages/meds";
import { IdiomPage } from "./pages/idiom";
import { HistoryPage } from "./pages/history";
import { PoemPage } from "./pages/poem";
import { SkyPage } from "./pages/sky";
import overlaysJson from "./overlays.json";

export type Overlay = { kind: "clock"; box: number[]; baseline: number; size: number; [k: string]: unknown };

/** Device-side overlays per page type (clock geometry). The sync endpoint attaches these to items. */
export function overlaysFor(page: RenderInput["type"]): Overlay[] {
  return ((overlaysJson as Record<string, unknown>)[page] as Overlay[] | undefined) ?? [];
}

export type RenderInput =
  | { type: "home"; data: HomeData }
  | { type: "weather"; data: WeatherData }
  | { type: "photos"; data: PhotoData }
  | { type: "portfolio"; data: PortfolioData }
  | { type: "news"; data: NewsData }
  | { type: "notes"; data: NotesData }
  | { type: "commute"; data: CommuteData }
  | { type: "morning"; data: MorningData }
  | { type: "reminders"; data: RemindersData }
  | { type: "agenda"; data: AgendaData }
  | { type: "day"; data: DayData }
  | { type: "world"; data: WorldData }
  | { type: "story"; data: StoryData }
  | { type: "routine"; data: RoutineData }
  | { type: "sports"; data: SportsData }
  | { type: "events"; data: EventsData }
  | { type: "word"; data: WordData }
  | { type: "meds"; data: MedsData }
  | { type: "idiom"; data: IdiomData }
  | { type: "history"; data: HistoryData }
  | { type: "poem"; data: PoemData }
  | { type: "sky"; data: SkyData };

export type RenderedPage = { png: Buffer; etag: string };

async function rasterize(element: ReactElement, profile: PanelProfile): Promise<Buffer> {
  const svg = await satori(element, { width: profile.width, height: profile.height, fonts: getFonts() });
  const png = new Resvg(svg, { background: "#ffffff", fitTo: { mode: "original" } }).render().asPng();
  return toPanelLevels(Buffer.from(png));
}

async function buildElement(input: RenderInput, profile: PanelProfile): Promise<ReactElement> {
  switch (input.type) {
    case "home":
      return <HomePage data={input.data} profile={profile} />;
    case "story":
      return <StoryPage data={input.data} profile={profile} />;
    case "routine":
      return <RoutinePage data={input.data} profile={profile} />;
    case "sports":
      return <SportsPage data={input.data} profile={profile} />;
    case "events":
      return <EventsPage data={input.data} profile={profile} />;
    case "weather":
      return <WeatherPage data={input.data} profile={profile} />;
    case "photos": {
      const box = photoBox(profile);
      const { panel, image } = input.data;
      if (!panel && !image) throw new Error("photo page needs a panel bitmap or an image");
      const imageUri = panel ? pngDataUri(panel) : await prepareImage(image!, box.width, box.height);
      const { caption, clock, weather } = input.data;
      return <PhotoPage imageUri={imageUri} caption={caption} clock={clock} weather={weather} profile={profile} />;
    }
    case "portfolio":
      return <PortfolioPage data={input.data} profile={profile} />;
    case "news": {
      const box = newsImageBox(profile);
      const stories = await Promise.all(
        input.data.stories.slice(0, 3).map(async ({ image, ...s }) => ({
          ...s,
          imageUri: image ? await prepareImage(image, box.width, box.height) : undefined,
        })),
      );
      return <NewsPage stories={stories} shortDate={input.data.clock.shortDate} edition={input.data.edition} profile={profile} />;
    }
    case "notes":
      return <NotesPage data={input.data} profile={profile} />;
    case "commute":
      return <CommutePage data={input.data} profile={profile} />;
    case "morning":
      return <MorningPage data={input.data} profile={profile} />;
    case "reminders":
      return <RemindersPage data={input.data} profile={profile} />;
    case "agenda":
      return <AgendaPage data={input.data} profile={profile} />;
    case "day":
      return <DayPage data={input.data} profile={profile} />;
    case "world":
      return <WorldPage data={input.data} profile={profile} />;
    case "word":
      return <WordPage data={input.data} profile={profile} />;
    case "meds":
      return <MedsPage data={input.data} profile={profile} />;
    case "idiom":
      return <IdiomPage data={input.data} profile={profile} />;
    case "history":
      return <HistoryPage data={input.data} profile={profile} />;
    case "poem":
      return <PoemPage data={input.data} profile={profile} />;
    case "sky":
      return <SkyPage data={input.data} profile={profile} />;
  }
}

/** The single renderer for PWA previews and the device. */
export async function renderPage(input: RenderInput, profile: PanelProfile = DEFAULT_PROFILE): Promise<RenderedPage> {
  const png = await rasterize(await buildElement(input, profile), profile);
  return { png, etag: createHash("sha1").update(png).digest("hex") };
}
