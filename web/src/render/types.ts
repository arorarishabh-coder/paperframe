export type PageType = "morning" | "agenda" | "day" | "home" | "world" | "weather" | "photos" | "portfolio" | "news" | "notes" | "commute" | "reminders" | "story" | "routine" | "sports" | "events" | "word" | "meds" | "idiom" | "history" | "poem" | "sky";

/** Local events near the frame (2026-10-07), worded for the page. */
export type EventsData = {
  title: string; // "This week near Coppell"
  source: string; // "Events from Ticketmaster"
  events: { weekday: string; day: string; name: string; where: string; kind: string }[]; // up to 8, by date
};

/** Sports: followed teams, already worded for the frame (2026-10-07). */
export type SportsData = {
  updated: string; // "Updated 4:10 PM"
  teams: { abbr: string; name: string; record: string | null; live: string | null; last: { result: "W" | "L" | "T" | ""; text: string } | null; next: string | null }[];
};

/** Kids' routine chart: picture steps ticked from the phone (2026-10-07). */
export type RoutineData = {
  clock: Clock;
  name: string; // "Bedtime"
  child: string | null; // "Ava"
  window: string; // "7:00 – 8:30 PM"
  cheer: string; // shown when every step is done
  steps: { icon: import("./routine-icons").RoutineIcon; label: string; done: boolean }[];
  /** After the routine: the results page (habit tracker) instead of the live chart. */
  results?: { when: string; message: string; week: { label: string; state: "full" | "part" | "none" | "off" | "future" }[] }; // when: "Last night", "This morning"
};

/** A picture-book page (story time): which story and which page (0 = the cover). */
export type StoryData = { storyId: string; page: number };

export type WeatherIcon = "clear" | "clear-night" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "snow" | "storm";

/** Local clock at render time. The device may redraw the time in place between syncs. */
export type Clock = {
  time: string; // "10:30"
  ampm: string; // "AM"
  date: string; // "September 22, 2026"
  weekday: string; // "Tuesday"
  shortDate: string; // "Tuesday, September 22"
};

export type Now = { temp: number; code: number; isDay: boolean; hi: number; lo: number; unit: "F" | "C" };

export type HomeData = {
  clock: Clock;
  month: { year: number; month: number; today: number }; // month 0-11
  weather: Now | null; // null until the user sets a city
  portfolio: { total: number; changePct: number } | null; // null without priced holdings
  markets: { name: string; changePct: number }[]; // up to 3
  topStory: { title: string; dek: string } | null;
};

export type WeatherData = {
  city: string;
  clock: Clock;
  current: Now & { feelsLike: number };
  outlook: string; // AI one-liner, e.g. "Foggy, clearing by 11 AM"
  hourly: { label: string; temp: number; code: number; isDay: boolean }[]; // 8
  daily: { day: string; hi: number; lo: number; code: number; precip: number }[]; // 7; precip = max chance %
  details: { label: string; value: string; moon?: number; sun?: boolean }[]; // 5–7: wind, humidity, UV, air, [pollen], sun (rise · set), moon (phase 0–1)
  art?: "cat" | "icon"; // the big picture: the weather cat (default) or the classic icon
};

export type PhotoData = {
  image?: Buffer; // original upload; renderer crops + dithers
  panel?: Buffer; // or: the stored, already-dithered bitmap at photoBox() size (preferred, QA-63)
  caption: string;
  clock: Clock;
  weather: Now | null;
};

export type PortfolioData = {
  asOf: string; // "10:45 AM"
  total: number;
  dayChange: number;
  dayChangePct: number;
  dayLabel: string; // "today", or the last session's weekday when markets are closed (QA-78)
  range: "1D" | "1W" | "1M" | "YTD" | "1Y";
  rangeChangePct: number;
  history: number[]; // portfolio value over the range
  historyLabels: string[]; // 4 evenly spaced dates
  markets: { name: string; value: string; change: string; up: boolean; spark: number[] }[]; // 6
  /** Every holding shown on the frame, largest first; the page fits as many as it can (the rest: "+N more"). */
  holdings: {
    symbol: string;
    name: string; // not drawn since the user asked for tickers only (2026-10-06)
    qty: number; // shares across accounts
    value: number; // market value
    changePct: number;
    dayChange: number; // $ today
    gain: number | null; // $ vs. average cost; null when a lot has no cost
    weight: number;
    spark: number[];
  }[];
  holdingsCount: number;
  page?: { index: number; count: number }; // positions continue over several pages ("1 of 2")
  accountValue: number; // Schwab's "Total accounts value" (positions + cash); the holdings total without Schwab
  cash: number | null; // "Total cash & cash investments" (negative on margin); null without Schwab
  accounts: number; // distinct accounts (manual holdings without one count as one)
  gain: { amount: number; pct: number } | null; // vs. average cost, only when every holding has a cost
  headlines: string[]; // up to 2 market headlines (PRD §7); not drawn since the 2026-10-06 redesign
  note: string; // data provenance, e.g. "Delayed quotes"
  alert: string | null; // needs the owner: a Schwab reconnect, holdings without a price
};

export type MorningData = {
  clock: Clock;
  weather: Now | null;
  outlook: string | null; // AI one-liner
  commute: { label: string; minutes: number; typical: number }[]; // up to 3
  story: { title: string; body: string } | null;
  note: { body: string; byline: string } | null;
  sleep: { asleep: string; detail: string } | null; // last night, from the iPhone shortcut
  today: { time: string; title: string }[]; // today's calendar events, height-fitted on the page; time "All day", "9:00 AM" or "Until 5:00 PM"
};

/** My Day: today's events + the AI's to-dos from email (or, without email, what's coming up next). */
export type DayData = {
  clock: Clock;
  today: { time: string; title: string; location: string | null }[];
  next: { label: string; events: { time: string; title: string; location: string | null }[] } | null; // e.g. "Tomorrow"
  mail: { tasks: { task: string; from: string; due: string | null }[]; note: string } | null; // note: "From 14 emails · 8:30 AM"
};

/** World Clock: each place's time now (the frame redraws it every minute), date and offset from home. */
export type WorldData = {
  clock: Clock;
  places: { label: string; tz: string; time: string; ampm: string; date: string; offset: string }[]; // offset e.g. "+5 h 30 m", "Same time", "−1 h"
};

export type AgendaData = {
  clock: Clock;
  days: { label: string; events: { time: string; title: string; location: string | null }[]; bins?: ("trash" | "recycling")[] }[]; // "Today", "Tomorrow", "Wednesday"…; bins: collection day icons
};

export type RemindersData = {
  clock: Clock;
  list: string; // e.g. "Groceries"
  updated: string; // "7:05 AM"
  items: { title: string; due: string | null }[]; // due already formatted ("Today", "Tue 5 PM")
};

export type CommuteData = {
  clock: Clock;
  updated: string; // "7:40 AM"
  from: string; // home label, e.g. "Home"
  rows: { label: string; minutes: number; typical: number; via: string | null; distance: string }[]; // up to 3
};

export type NotesData = {
  clock: Clock;
  notes: { body: string; byline: string; doodle?: string }[]; // newest first, up to 4; byline e.g. "Mom · 9:41 PM"; doodle = PNG data URI (body may be "")
};

export type NewsData = {
  clock: Clock;
  edition: string; // "Morning"
  stories: { kicker: string; title: string; body: string; image?: Buffer }[]; // 3
};

/** Word of the day (lib/words.ts): one uncommon English word, its meaning, an example and its origin. */
export type WordData = {
  clock: Clock;
  word: string;
  pos: string; // "noun"
  say: string; // "PET-ri-kor"
  meaning: string;
  example: string;
  origin?: string;
  /** "New today" / "From yesterday" / "From 3 days ago" / "From last week", with the card's place in the day's set. */
  tag?: { label: string; n: number; of: number };
};

/** Idiom of the day: the phrase, what it means, an example, and where it comes from (if well established). */
export type IdiomData = {
  clock: Clock;
  idiom: string;
  meaning: string;
  example: string;
  origin?: string;
  tag?: { label: string; n: number; of: number };
};

/** One event that happened on today's date, from Wikipedia's "On this day" (selected anniversaries). */
export type HistoryData = {
  clock: Clock;
  year: number;
  yearsAgo: number;
  text: string;
  n: number;
  of: number;
};

/** A short public-domain poem, one a day. */
export type PoemData = {
  clock: Clock;
  title: string;
  author: string;
  lines: string[];
};

/** Tonight's sky from the frame's location, worked out on the server (no API). */
export type SkyData = {
  clock: Clock;
  place: string; // "Coppell"
  at: string; // "9 PM": the time the sky is drawn for
  sunset: string; // "5:24 PM"
  dark: string | null; // end of astronomical twilight, "6:51 PM"
  moon: { phase: string; lit: number; waxing: boolean; rise: string | null; set: string | null; up: boolean };
  /** Planets and bright stars above the horizon at `at`: compass direction 0-360, height 0-90 degrees. */
  objects: { name: string; kind: "planet" | "star" | "moon"; az: number; alt: number; dir: string; note?: string }[];
  /** A meteor shower near its peak, or a notable event (eclipse, opposition), if any. */
  event: string | null;
};

/** Today's medicines and vitamins by person and time of day; yesterday's untickeds at the foot. */
export type MedsData = {
  clock: Clock;
  slots: { key: string; label: string }[]; // only the times of day used today
  people: { name: string; cells: { name: string; dose: string | null; note: string | null }[][] }[]; // cells[i] = slots[i]
  page: { n: number; of: number } | null; // when the plan runs over several frame pages
  more: number; // people left out even after MAX_MED_PAGES pages
  yesterday: string | null; // page 1 only: "Yesterday: all 6 ticked" / "Not ticked yesterday: Vitamin D (Ravi, morning) +2 more"
};
