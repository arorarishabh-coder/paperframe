import { readFileSync } from "node:fs";
import path from "node:path";
import type { RenderInput } from "./index";
import type { Clock, Now } from "./types";
import { paginateMeds } from "./pages/meds";
import { POEMS } from "../lib/poems-data";
import { IDIOMS } from "../lib/idioms";
import { skyTonight } from "../lib/data/sky";
import { poemSize } from "./pages/poem";

/** Sample data for previews and visual QA — no API keys needed. Mirrors the design file's sample content. */
const fixture = (f: string) => readFileSync(path.join(process.cwd(), "fixtures", f));
const doodle = () => `data:image/png;base64,${fixture("doodle.png").toString("base64")}`;

const clock: Clock = {
  time: "10:30",
  ampm: "AM",
  date: "September 22, 2026",
  weekday: "Tuesday",
  shortDate: "Tuesday, September 22",
};

const now: Now = { temp: 61, code: 2, isDay: true, hi: 71, lo: 56, unit: "F" };

function wave(n: number, base: number, amp: number, seed: number, drift: number) {
  return Array.from({ length: n }, (_, i) => base + amp * Math.sin(i / 7 + seed) + i * drift + amp * 0.35 * Math.sin(i / 2.3 + seed * 2));
}

export function sampleInputs(): Record<string, RenderInput> {
  return {
    home: {
      type: "home",
      data: {
        clock,
        month: { year: 2026, month: 8, today: 22 },
        weather: now,
        portfolio: { total: 284512, changePct: 1.24 },
        markets: [
          { name: "S&P 500", changePct: 0.62 },
          { name: "Nasdaq", changePct: 0.91 },
          { name: "Dow", changePct: 0.18 },
        ],
        topStory: {
          title: "Fed holds rates steady and signals patience into winter",
          dek: "Officials want several more months of data before cutting. Mortgage rates eased slightly.",
        },
      },
    },
    weather: {
      type: "weather",
      data: {
        city: "San Francisco",
        clock: { ...clock, time: "7:02" },
        current: { ...now, code: 45, feelsLike: 60 },
        outlook: "Foggy, clearing by 11 AM",
        hourly: (
          [["Now", 61, 45], ["9 AM", 62, 45], ["10", 64, 2], ["11", 66, 2], ["12 PM", 68, 0], ["1", 70, 0], ["2", 71, 0], ["3", 70, 0]] as const
        ).map(([label, temp, code]) => ({ label, temp, code, isDay: true })),
        daily: (
          [["Tue", 71, 56, 2, 5], ["Wed", 74, 57, 0, 0], ["Thu", 69, 55, 2, 10], ["Fri", 65, 54, 61, 80], ["Sat", 63, 53, 45, 30], ["Sun", 67, 54, 2, 0], ["Mon", 72, 56, 0, 0]] as const
        ).map(([day, hi, lo, code, precip]) => ({ day, hi, lo, code, precip })),
        details: [
          { label: "Wind", value: "12 mph W" },
          { label: "Humidity", value: "82%" },
          { label: "UV index", value: "6 High" },
          { label: "Air", value: "42 Good" },
          { label: "Pollen", value: "Moderate" },
          { label: "Sun", value: "7:21 · 7:07", sun: true },
          { label: "Moon", value: "Gibbous", moon: 0.38 },
        ],
      },
    },
    photos: {
      type: "photos",
      data: { image: fixture("portrait.jpg"), caption: "Collect moments, not things.", clock: { ...clock, time: "9:30" }, weather: now },
    },
    "photos-landscape": {
      type: "photos",
      data: {
        image: fixture("landscape.jpg"),
        caption: "Some places ask nothing of you but to stand still and look.",
        clock: { ...clock, time: "9:30" },
        weather: now,
      },
    },
    portfolio: {
      type: "portfolio",
      data: {
        asOf: "10:45 AM",
        note: "Quotes delayed 15 min",
        headlines: [
          "Treasury yields slip as traders weigh a slower pace of rate cuts into year-end",
          "Chipmakers lag the broader market after a supplier trims its revenue outlook",
        ],
        total: 284512,
        dayChange: 3482,
        dayChangePct: 1.24,
        dayLabel: "today",
        range: "1M",
        rangeChangePct: 4.8,
        history: wave(64, 270000, 7000, 0, 190),
        historyLabels: ["Aug 22", "Sep 1", "Sep 11", "Sep 22"],
        markets: (
          [
            ["S&P 500", "6,612", "+0.62%", true],
            ["Nasdaq", "22,418", "+0.91%", true],
            ["Dow Jones", "46,103", "+0.18%", true],
            ["Russell 2000", "2,410", "−0.34%", false],
            ["10-yr Treasury", "4.12%", "−0.03", false],
            ["Bitcoin", "112,340", "+1.80%", true],
          ] as const
        ).map(([name, value, change, up], i) => ({ name, value, change, up, spark: wave(24, 0, 8, i * 1.3, up ? 0.9 : -0.9) })),
        holdings: (
          [
            ["AAPL", "Apple", 48210, 0.8], ["VOO", "S&P 500 ETF", 62904, 0.6], ["NVDA", "Nvidia", 41377, 2.9], ["BRK.B", "Berkshire", 18650, -0.2],
            ["MSFT", "Microsoft", 33812, 1.1], ["AMZN", "Amazon", 21406, 1.4], ["GOOGL", "Alphabet", 19988, 0.9], ["TSLA", "Tesla", 9142, -1.7],
            ["COST", "Costco", 4210, 0.3], ["JPM", "JPMorgan Chase", 2950, -0.4], ["SCHD", "Schwab US Dividend", 1340, 0.2], ["KO", "Coca-Cola", 523, 0.1], ["XYZ", "Block", -760, -0.2],
          ] as const
          ).map(([symbol, name, value, changePct], i) => ({ symbol, name, qty: Math.round(value / 137) / (i === 2 ? 1 : 1) + (i === 4 ? 0.9993 : 0), value, changePct, dayChange: (value * changePct) / 100, gain: i === 3 ? -1840 : i === 9 ? null : value * 0.18, weight: value / 284512 /* the other ~7%: hidden holdings */, spark: wave(22, value, value * 0.04, i * 0.9, changePct > 0 ? 0.6 : -0.6) })),
        holdingsCount: 12,
        page: { index: 1, count: 2 },
        accountValue: 268687,
        cash: -15825,
        accounts: 3,
        gain: { amount: 41210, pct: 16.9 },
        alert: null,
      },
    },
    morning: {
      type: "morning",
      data: {
        clock,
        weather: now,
        outlook: "Foggy, clearing by 11 AM",
        commute: [
          { label: "Office", minutes: 24, typical: 18 },
          { label: "School", minutes: 9, typical: 8 },
          { label: "Gym", minutes: 12, typical: 11 },
        ],
        story: { title: "Fed holds rates steady into winter", body: "Policymakers left the benchmark rate unchanged, citing cooling but uneven inflation, and signalled patience." },
        note: { body: "Dinner at 7, leftovers in the fridge", byline: "Mom · 5:12 PM" },
        sleep: { asleep: "Slept 6 h 48 m", detail: "Deep 1 h 6 m · REM 1 h 24 m · 11:42 PM–7:05 AM" },
        today: [
          { time: "All day", title: "Ava's birthday" },
          { time: "9:00 AM", title: "Team standup" },
          { time: "12:30 PM", title: "Lunch with Sam" },
        ],
      },
    },
    agenda: {
      type: "agenda",
      data: {
        clock,
        days: [
          { label: "Today", events: [{ time: "All day", title: "Ava's birthday", location: null }, { time: "9:00 AM", title: "Team standup", location: "Zoom" }, { time: "12:30 PM", title: "Lunch with Sam", location: "Cafe Lumen" }, { time: "6:00 PM", title: "Soccer practice", location: "North field" }] },
          { label: "Tomorrow", events: [{ time: "8:15 AM", title: "Dentist", location: "Main St Dental" }], bins: ["trash", "recycling"] },
          { label: "Thursday, Sep 24", events: [{ time: "All day", title: "School holiday", location: null }, { time: "7:00 PM", title: "Book club", location: null }] },
          { label: "Saturday, Sep 26", events: [{ time: "10:00 AM", title: "Farmers market", location: null }] },
        ],
      },
    },
    events: {
      type: "events",
      data: {
        title: "This week near Coppell",
        source: "Events from Ticketmaster",
        events: [
          { weekday: "Thu", day: "8", name: "Dallas Cowboys vs. Tampa Bay Buccaneers", where: "7:15 PM · AT&T Stadium", kind: "Sports · Football" },
          { weekday: "Thu", day: "8", name: "Sonic Live in Concert", where: "8 PM · The Pavilion at Toyota Music Factory", kind: "Arts · Classical" },
          { weekday: "Fri", day: "9", name: "Role Model Presents: Chuck On Tour", where: "8 PM · The Pavilion at Toyota Music Factory", kind: "Music · Pop" },
          { weekday: "Sat", day: "10", name: "Oklahoma Sooners Football vs. Texas Longhorns Football", where: "2:30 PM · Cotton Bowl", kind: "Sports · Football · from $95" },
          { weekday: "Sat", day: "10", name: "Kacey Musgraves - Middle of Nowhere Tour", where: "7:30 PM · American Airlines Center", kind: "Music · Country" },
          { weekday: "Sun", day: "11", name: "wave to earth - the pieces tour", where: "8:15 PM · The Pavilion at Toyota Music Factory", kind: "Music · Pop" },
          { weekday: "Mon", day: "12", name: "Logic & G-Eazy: The Endless Summer Tour Part II", where: "7 PM · The Pavilion at Toyota Music Factory", kind: "Music · Hip-Hop/Rap" },
          { weekday: "Tue", day: "13", name: "Dallas Stars vs. Colorado Avalanche", where: "7:30 PM · American Airlines Center", kind: "Sports · Hockey" },
        ],
      },
    },
    sports: {
      type: "sports",
      data: {
        updated: "Updated 4:10 PM",
        teams: [
          { abbr: "DAL", name: "Dallas Cowboys", record: "2-2", live: null, last: { result: "W", text: "34–30 at HOU · Sun" }, next: "Next: Thu 7:15 PM vs TB · Prime Video" },
          { abbr: "DAL", name: "Dallas Mavericks", record: "0-0", live: "DAL 58–61 HOU · 3rd Qtr", last: null, next: null },
          { abbr: "TEX", name: "Texas Rangers", record: "80-82", live: null, last: { result: "L", text: "4–6 at MIN · Sep 27" }, next: null },
          { abbr: "ARS", name: "Arsenal", record: "4-0-1", live: null, last: { result: "L", text: "0–3 at BHA · Sep 19" }, next: "Next: Sat 6:30 AM vs LEE · USA Net" },
          { abbr: "IND", name: "India", record: null, live: null, last: null, next: null },
          { abbr: "DAL", name: "Dallas Stars", record: "1-0-0", live: null, last: { result: "W", text: "4–2 vs COL · Tue" }, next: "Next: Today 7:00 PM at CHI · ESPN+" },
        ],
      },
    },
    routine: {
      type: "routine",
      data: {
        clock,
        name: "Bedtime",
        child: "Ava",
        window: "7:00 – 8:30 PM",
        cheer: "Sweet dreams, Ava.",
        steps: [
          { icon: "bath", label: "Bath time", done: true },
          { icon: "pyjamas", label: "Pyjamas", done: true },
          { icon: "teeth", label: "Brush teeth", done: true },
          { icon: "potty", label: "Potty", done: false },
          { icon: "tidy", label: "Tidy toys", done: false },
          { icon: "story", label: "Story time", done: false },
          { icon: "bed", label: "Bed", done: false },
        ],
      },
    },
    "routine-morning": {
      type: "routine",
      data: {
        clock,
        name: "Morning",
        child: null,
        window: "7:00 – 8:30 AM",
        cheer: "Have a happy day!",
        steps: [
          { icon: "sun", label: "Wake up", done: true },
          { icon: "dress", label: "Get dressed", done: false },
          { icon: "breakfast", label: "Breakfast", done: false },
          { icon: "shoes", label: "Shoes on", done: false },
        ],
      },
    },
    "routine-long": {
      type: "routine",
      data: {
        clock,
        name: "After-school routine",
        child: "Alexandra-Charlotte",
        window: "3:30 – 5:00 PM",
        cheer: "Great job!",
        steps: ["backpack", "wash", "water", "tidy", "hair", "shoes", "dress", "story"].map((icon, i) => ({ icon: icon as "bath", label: "Very long label", done: i % 2 === 0 })),
      },
    },
    "routine-results": {
      type: "routine",
      data: {
        clock,
        name: "Bedtime",
        child: "Ava",
        window: "7:00 – 8:30 PM",
        cheer: "Sweet dreams, Ava.",
        steps: ["bath", "pyjamas", "teeth", "potty", "tidy", "story", "bed"].map((icon, i) => ({ icon: icon as "bath", label: icon, done: i !== 4 })),
        results: {
          when: "Last night",
          message: "So many stars, Ava! Great work with brush teeth.",
          week: (["full", "part", "full", "full", "part", "off", "none"] as const).map((state, i) => ({ label: "MTWTFSS"[i], state })),
        },
      },
    },
    "routine-results-all": {
      type: "routine",
      data: {
        clock,
        name: "Morning",
        child: null,
        window: "7:00 – 8:30 AM",
        cheer: "Have a happy day!",
        steps: ["sun", "dress", "breakfast", "shoes"].map((icon) => ({ icon: icon as "sun", label: icon, done: true })),
        results: { when: "This morning", message: "All done, all by you! High five!", week: (["full", "full", "full", "none", "none", "off", "off"] as const).map((state, i) => ({ label: "MTWTFSS"[i], state })) },
      },
    },
    "routine-done": {
      type: "routine",
      data: {
        clock,
        name: "Bedtime",
        child: "Ava",
        window: "7:00 – 8:30 PM",
        cheer: "Sweet dreams, Ava.",
        steps: ["bath", "pyjamas", "teeth", "story", "bed"].map((icon) => ({ icon: icon as "bath", label: icon, done: true })),
      },
    },
    reminders: {
      type: "reminders",
      data: {
        clock,
        list: "Groceries",
        updated: "7:05 AM",
        items: [
          { title: "Milk", due: null },
          { title: "Eggs", due: null },
          { title: "Call the plumber about the upstairs sink", due: "Today 5 PM" },
          { title: "Birthday card for Ava", due: "Tue" },
          { title: "Coffee beans", due: null },
        ],
      },
    },
    commute: {
      type: "commute",
      data: {
        clock,
        updated: "7:40 AM",
        from: "Home",
        rows: [
          { label: "Office", minutes: 24, typical: 18, via: "I-635 W", distance: "14.2 mi" },
          { label: "School", minutes: 9, typical: 8, via: "Denton Tap Rd", distance: "3.1 mi" },
          { label: "Gym", minutes: 12, typical: 11, via: "S Belt Line Rd", distance: "5.6 mi" },
        ],
      },
    },
    notes: {
      type: "notes",
      data: {
        clock,
        notes: [
          { body: "Dinner at 7, leftovers in the fridge", byline: "Mom · 5:12 PM" },
          { body: "Happy birthday Ava!", byline: "Dad · 8:03 AM" },
        ],
      },
    },
    news: {
      type: "news",
      data: {
        clock,
        edition: "Morning",
        stories: [
          {
            kicker: "Economy",
            title: "Fed holds rates steady and signals patience into winter",
            body: "Policymakers left the benchmark rate unchanged on Tuesday, citing cooling but uneven inflation. The statement dropped language about further tightening, and the chair said the committee wants several more months of data before moving. Markets priced in a cut early next year. Mortgage rates, which track longer-term bonds, eased slightly after the announcement.",
            image: fixture("news.jpg"),
          },
          {
            kicker: "Technology",
            title: "First solid-state battery cells ship to automakers",
            body: "A pilot factory began delivering solid-state cells to two carmakers for road testing, a milestone the industry has chased for a decade. The cells replace liquid electrolyte with a ceramic layer, promising faster charging and lower fire risk. Volumes are small, and the company says mass production is at least three years away, pending durability results.",
            image: fixture("news2.jpg"),
          },
          {
            kicker: "Science",
            title: "Deep-sea survey maps a coral reef twice the expected size",
            body: "Researchers using autonomous submarines have mapped a cold-water coral reef stretching nearly 300 miles along the continental slope, roughly double earlier estimates. The reef sits below 2,000 feet, beyond sunlight, and feeds on drifting particles. Scientists say the find strengthens the case for protecting the area from bottom trawling while they study how it survived.",
          },
        ],
      },
    },
  };
}

/** Worst-case inputs: long text, extreme numbers, empty data. Every page must stay inside the panel with no half-cut lines. */
export function stressInputs(): Record<string, RenderInput> {
  const s = sampleInputs();
  const home = s.home as Extract<RenderInput, { type: "home" }>;
  const weather = s.weather as Extract<RenderInput, { type: "weather" }>;
  const photos = s.photos as Extract<RenderInput, { type: "photos" }>;
  const portfolio = s.portfolio as Extract<RenderInput, { type: "portfolio" }>;
  const news = s.news as Extract<RenderInput, { type: "news" }>;
  return {
    "stress-home": {
      type: "home",
      data: {
        ...home.data,
        clock: { ...clock, time: "12:58", ampm: "PM", date: "September 30, 2026", weekday: "Wednesday" },
        month: { year: 2026, month: 7, today: 31 },
        weather: { ...now, temp: -12, code: 95, hi: 104, lo: -20 },
        portfolio: { total: 1234567.89, changePct: -12.35 },
        topStory: {
          title: "Supreme Court agrees to hear sweeping challenge to federal agency rulemaking powers in landmark case",
          dek: "The justices will consider whether decades of precedent giving deference to agencies should be overturned, a move that could reshape regulation of everything from air quality to banking and beyond.",
        },
      },
    },
    "stress-weather": {
      type: "weather",
      data: {
        ...weather.data,
        city: "Llanfairpwllgwyngyll-on-the-Sea, Anglesey, United Kingdom",
        current: { ...weather.data.current, temp: 104, hi: 110, lo: 88, feelsLike: 112 },
        outlook: "Dangerous heat through the evening; stay indoors between noon and 6 PM and drink plenty of water",
        daily: weather.data.daily.map((d) => ({ ...d, hi: 108, lo: -10, precip: 100 })),
      },
    },
    "stress-photo": {
      type: "photos",
      data: {
        ...photos.data,
        caption: "Every ordinary Tuesday with you turns out to be the one I keep coming back to, long after the light has gone and the coffee has gone cold.",
      },
    },
    "stress-portfolio": {
      type: "portfolio",
      data: {
        ...portfolio.data,
        total: 12345678,
        dayChange: -234567,
        dayChangePct: -1.87,
        history: [portfolio.data.total],
        holdings: [
          ...portfolio.data.holdings.map((h, i) => (i === 6 ? { ...h, name: "Alphabet Inc. Class A Common Stock", value: 1234567 } : h)),
          ...["V", "MA", "PG", "XOM", "BRK.A", "WWWWW"].map((t, i) => ({ symbol: t, name: "Wide Wordy Name", qty: 3174.0771, value: 9876543 - i, changePct: -12.3, dayChange: -1234567, gain: -2345678, weight: 0.13, spark: [] })),
        ],
        holdingsCount: 18,
        alert: "Schwab sign-in expired · reconnect in the app",
        gain: { amount: -1234567, pct: -9.1 },
      },
    },
    "stress-news-empty": { type: "news", data: { ...news.data, stories: [] } },
    // Worst case at the AI budgets (44-char headline, 130-char extract), wide letters: must fit, no "…".
    "stress-news-max": {
      type: "news",
      data: {
        ...news.data,
        stories: news.data.stories.map((st) => ({
          ...st,
          title: "Wildfire Moves Toward Homes Near Highway W",
          body: "Wardens warned on Monday that dry winds would push the WWII-era blaze toward mountain homes and ordered more crews in by nightfall.",
        })),
      },
    },
    "stress-reminders-many": {
      type: "reminders",
      data: {
        clock,
        list: "Family chores and errands list",
        updated: "10:58 PM",
        items: Array.from({ length: 17 }, (_, i) => ({ title: i % 3 ? `Errand number ${i + 1}` : "Pick up the dry cleaning before the store closes at six tonight", due: i % 4 ? null : "Today 5 PM" })),
      },
    },
    "stress-agenda-busy": {
      type: "agenda",
      data: {
        clock,
        days: ["Today", "Tomorrow", "Wednesday, Sep 23", "Thursday, Sep 24", "Friday, Sep 25", "Saturday, Sep 26", "Sunday, Sep 27"].map((label, d) => ({
          label,
          events: Array.from({ length: d === 0 ? 11 : 4 }, (_, i) => ({
            time: i === 0 ? "All day" : `${((i + 6) % 12) + 1}:00 ${i + 7 < 12 ? "AM" : "PM"}`,
            title: i % 3 === 1 ? "Quarterly planning review with the whole regional leadership team" : `Event ${i + 1}`,
            location: i % 2 ? "Conference Room B, 4th floor" : null,
          })),
        })),
      },
    },
    "stress-agenda-words": {
      type: "agenda",
      data: {
        clock,
        days: [
          { label: "Today", events: [
            { time: "8:00 AM", title: "COPPELL MIDDLE SCHOOL NORTH PARENT TEACHER CONFERENCE NIGHT", location: "COPPELL MIDDLE SCHOOL NORTH" },
            { time: "9:30 AM", title: "https://meet.google.com/abc-defg-hij-klmn-opqrst", location: "Valley Ranch Elementary School" },
            { time: "11:00 AM", title: "Mammogram + MMWW review", location: "Wellness Women's Health Center Main Building" },
          ] },
          { label: "Tomorrow", events: [] },
          { label: "Thursday, Sep 24", events: Array.from({ length: 5 }, (_, i) => ({ time: `${i + 9}:00 AM`, title: `Thursday item ${i + 1}`, location: null })) },
          { label: "Friday, Sep 25", events: Array.from({ length: 5 }, (_, i) => ({ time: `${i + 9}:00 AM`, title: `Friday item ${i + 1}`, location: null })) },
        ],
      },
    },
    day: {
      type: "day",
      data: {
        clock,
        today: [
          { time: "All day", title: "Ava's birthday", location: null },
          { time: "9:00 AM", title: "Team standup", location: "Teams" },
          { time: "12:30 PM", title: "Lunch with Sam", location: "Cafe Lumen" },
          { time: "3:00 PM", title: "Quarterly budget review", location: "Room 4B" },
        ],
        next: { label: "Tomorrow", events: [{ time: "8:15 AM", title: "Dentist", location: null }] },
        mail: {
          tasks: [
            { task: "Approve Priya's vacation request", from: "Priya", due: "Today" },
            { task: "Send Q3 numbers to finance", from: "Mark", due: "Fri" },
            { task: "Sign the school field trip form", from: "Coppell ISD", due: "Oct 12" },
            { task: "Reply to Sam about the offsite venue", from: "Sam", due: null },
          ],
          note: "From 23 emails · 8:30 AM",
        },
      },
    },
    "day-no-mail": {
      type: "day",
      data: {
        clock,
        today: [{ time: "9:00 AM", title: "Team standup", location: null }],
        next: { label: "Tomorrow", events: [{ time: "All day", title: "School holiday", location: null }, { time: "8:15 AM", title: "Dentist", location: "Main St Dental" }] },
        mail: null,
      },
    },
    "stress-day-busy": {
      type: "day",
      data: {
        clock,
        today: Array.from({ length: 9 }, (_, i) => ({ time: i ? `${i + 7}:00 AM`.replace(/^1[3-9]|^2\d/, (h) => String(+h - 12)) : "All day", title: i % 2 ? "Quarterly planning review with the whole regional leadership team" : "STANDUP WITH ENGINEERING", location: i % 3 ? "Conference Room B, 4th floor" : null })),
        next: null,
        mail: {
          tasks: Array.from({ length: 6 }, (_, i) => ({ task: i % 2 ? "Review and approve the revised vendor contract terms" : "Call back", from: i % 2 ? "Margaret Wilkinson" : "Bob", due: i % 3 ? "Tomorrow" : null })),
          note: "From 40 emails · 10:30 AM",
        },
      },
    },
    "stress-day-edges": {
      type: "day",
      data: {
        clock,
        today: [
          { time: "Until 12:30 PM", title: "Offsite with the leadership team", location: "Gaylord Texan Resort, Grapevine" },
          { time: "Until 11:45 AM", title: "Conference", location: null },
          { time: "All day", title: "Vacation", location: null },
          { time: "Until 5:00 PM", title: "Jury duty", location: "George Allen Courts Building" },
          { time: "4:30 PM", title: "Pick up Ava", location: null },
          { time: "6:00 PM", title: "Dinner", location: null },
        ],
        next: null,
        mail: {
          tasks: [
            { task: "Approve the vendor contract", from: "Margaret Wilkinson-Wu", due: "Tomorrow" },
            { task: "Sign form", from: "verylongsendernamewithoutanyspaces@contoso", due: "Wednesday" },
            { task: "Reply about Friday", from: "Coppell ISD Transportation", due: "Oct 12" },
          ],
          note: "From 40 emails · 10:30 AM",
        },
      },
    },
    "stress-day-empty": { type: "day", data: { clock, today: [], next: null, mail: { tasks: [], note: "From 3 emails · 7:00 AM" } } },
    world: {
      type: "world",
      data: {
        clock,
        places: [
          { label: "Dallas", tz: "America/Chicago", time: "9:30", ampm: "PM", date: "Sun, Oct 4", offset: "Home" },
          { label: "London", tz: "Europe/London", time: "3:30", ampm: "AM", date: "Mon, Oct 5", offset: "+6 h" },
          { label: "New Delhi", tz: "Asia/Kolkata", time: "8:00", ampm: "AM", date: "Mon, Oct 5", offset: "+10 h 30 m" },
          { label: "Tokyo", tz: "Asia/Tokyo", time: "11:30", ampm: "AM", date: "Mon, Oct 5", offset: "+14 h" },
        ],
      },
    },
    "world-1": { type: "world", data: { clock, places: [{ label: "New Delhi", tz: "Asia/Kolkata", time: "8:00", ampm: "AM", date: "Monday, October 5", offset: "+10 h 30 m" }] } },
    "world-2": {
      type: "world",
      data: {
        clock,
        places: [
          { label: "Mom & Dad, Chandigarh", tz: "Asia/Kolkata", time: "12:00", ampm: "AM", date: "Mon, Oct 5", offset: "+10 h 30 m" },
          { label: "San Francisco", tz: "America/Los_Angeles", time: "11:30", ampm: "AM", date: "Sun, Oct 4", offset: "−2 h" },
        ],
      },
    },
    word: {
      type: "word",
      data: { clock, word: "petrichor", pos: "noun", say: "PET-ri-kor", meaning: "The earthy smell that rises when rain falls on dry ground.", example: "After a month without rain, the first storm filled the street with petrichor.", origin: "Coined in 1964 from Greek petra (stone) and ichor, the fluid in the veins of the gods." },
    },
    "stress-word-long": {
      type: "word",
      data: { clock, word: "sesquipedalian", pos: "adjective", say: "ses-kwi-pe-DAY-lee-an", meaning: "The idea that only your own mind is sure to exist; extreme self-absorption, said at length for testing.", example: "A bout of lethologica left him describing it as “the thing for the soup”, which nobody at the table understood.", origin: "From medieval Latin quinta essentia, a “fifth element” beyond earth, air, fire and water, which alchemists sought." },
    },
    "word-set": {
      type: "word",
      data: { clock, word: "acumen", pos: "noun", say: "AK-yoo-men", meaning: "The ability to make good judgments quickly, especially in business.", example: "Her business acumen turned a food truck into four restaurants.", origin: "Latin for sharpness or a point.", tag: { label: "From 3 days ago", n: 14, of: 20 } },
    },
    idiom: { type: "idiom", data: { clock, ...IDIOMS[6], tag: { label: "New today", n: 1, of: 4 } } },
    "stress-idiom-long": { type: "idiom", data: { clock, ...IDIOMS.find((i) => i.idiom.startsWith("when in Rome"))!, tag: { label: "From yesterday", n: 4, of: 4 } } },
    "stress-idiom-noorigin": { type: "idiom", data: { clock, ...IDIOMS.find((i) => !i.origin)!, tag: { label: "New today", n: 2, of: 4 } } },
    history: { type: "history", data: { clock, year: 1959, yearsAgo: 67, text: "The Sound of Music, a musical by Rodgers and Hammerstein based on The Story of the Trapp Family Singers, opened on Broadway at the Lunt-Fontanne Theatre.", n: 3, of: 6 } },
    "stress-history-long": { type: "history", data: { clock, year: 534, yearsAgo: 1492, text: "American Revolutionary War: A Dutch fort on Sint Eustatius fired The First Salute to the brig Andrew Doria of the Continental Navy, marking the first international recognition of the American flag, a moment long remembered on the island and in the navy, said here at length to test the longest event text we allow.", n: 6, of: 6 } },
    poem: { type: "poem", data: { clock, ...POEMS.find((p) => p.title === "Sonnet 18")! } },
    "stress-poem-tall": { type: "poem", data: { clock, ...POEMS.reduce((a, b) => ((poemSize(b.lines, 800, 480) ?? 0) < (poemSize(a.lines, 800, 480) ?? 0) ? b : a)) } },
    "stress-poem-indent": { type: "poem", data: { clock, ...POEMS.find((p) => p.title === "Pied Beauty")! } },
    sky: { type: "sky", data: { clock, ...skyTonight(32.95, -97.0, "America/Chicago", "2026-11-16", "Coppell") } },
    "sky-summer": { type: "sky", data: { clock, ...skyTonight(32.95, -97.0, "America/Chicago", "2026-06-21", "Coppell") } },
    "sky-eclipse": { type: "sky", data: { clock, ...skyTonight(32.95, -97.0, "America/Chicago", "2026-08-27", "Coppell") } },
    "stress-word-noorigin": { type: "word", data: { clock, word: "wistful", pos: "adjective", say: "WIST-ful", meaning: "Full of a gentle, sad longing.", example: "She gave a wistful look at the beach photos from last summer." } },
    meds: {
      type: "meds",
      data: {
        clock,
        slots: [{ key: "morning", label: "Morning" }, { key: "evening", label: "Evening" }, { key: "bedtime", label: "Bedtime" }],
        people: [
          { name: "Dad", cells: [[{ name: "Vitamin D", dose: "2000 IU", note: "with breakfast" }, { name: "Omega-3", dose: "1 capsule", note: null }], [{ name: "Metformin", dose: "500 mg", note: "with dinner" }], []] },
          { name: "Mom", cells: [[{ name: "Iron", dose: "65 mg", note: null }], [], [{ name: "Magnesium", dose: "200 mg", note: null }]] },
          { name: "Ava", cells: [[{ name: "Kids multivitamin", dose: "1 gummy", note: null }], [], []] },
        ],
        page: null,
        more: 0,
        yesterday: "Not ticked yesterday: Omega-3 (Dad, morning), Magnesium (Mom, bedtime)",
      },
    },
    "stress-meds-full": {
      type: "meds",
      data: {
        clock,
        slots: ["Morning", "Midday", "Evening", "Bedtime"].map((label) => ({ key: label.toLowerCase(), label })),
        people: paginateMeds(
          ["Grandpa Harbhajan", "Grandma", "Dad", "Mom", "Ava", "Leo"].map((name, i) => ({
            name,
            cells: [0, 1, 2, 3].map((c) => (c % 2 === i % 2 ? [{ name: "Levothyroxine sodium", dose: "100 mcg", note: "30 min before food" }, { name: "Vitamin B12", dose: null, note: null }] : [])),
          })),
          4,
        ).pages[0],
        page: { n: 1, of: 3 },
        more: 0,
        yesterday: "Yesterday: all 14 ticked",
      },
    },
    "stress-meds-longword": {
      type: "meds",
      data: {
        clock,
        slots: ["Morning", "Midday", "Evening", "Bedtime"].map((label) => ({ key: label.toLowerCase(), label })),
        people: paginateMeds(
          [{ name: "Grandmother Sushila", cells: [[{ name: "Hydroxychloroquine", dose: "200 mg", note: null }], [{ name: "Amoxicillin-clavulanate", dose: "875 mg", note: "with food" }], [{ name: "Acetaminophen", dose: "500 mg", note: null }], [{ name: "Cholecalciferol", dose: "1000 IU", note: null }]] }],
          4,
        ).pages[0],
        page: null,
        more: 0,
        yesterday: "Not ticked yesterday: Hydroxychloroquine (Grandmother Sushila, morning) +3 more",
      },
    },
    "stress-meds-tallperson": {
      type: "meds",
      data: {
        clock,
        slots: ["Morning", "Midday", "Evening", "Bedtime"].map((label) => ({ key: label.toLowerCase(), label })),
        people: paginateMeds(
          [{ name: "Dad", cells: [Array.from({ length: 6 }, (_, i) => ({ name: `Supplement ${i + 1}`, dose: "1 capsule", note: "with breakfast" })), [], [], []] }],
          4,
        ).pages[0],
        page: { n: 1, of: 2 },
        more: 0,
        yesterday: null,
      },
    },
    "stress-world-6": {
      type: "world",
      data: {
        clock,
        places: ["Honolulu", "San Francisco", "New York", "London", "Kathmandu", "Auckland"].map((label, i) => ({ label, tz: "UTC", time: ["10:45", "12:45", "3:45", "8:45", "1:30", "7:45"][i], ampm: i < 4 ? "PM" : "AM", date: i < 4 ? "Sun, Oct 4" : "Mon, Oct 5", offset: ["−5 h", "−2 h", "+1 h", "+6 h", "+10 h 45 m", "+18 h"][i] })),
      },
    },
    "stress-agenda-quiet": { type: "agenda", data: { clock, days: [{ label: "Today", events: [] }, { label: "Tomorrow", events: [{ time: "9:00 AM", title: "Dentist", location: null }] }] } },
    "stress-reminders-empty": { type: "reminders", data: { clock, list: "Groceries", updated: "7:05 AM", items: [] } },
    "stress-morning-sparse": {
      type: "morning",
      data: { sleep: null, today: [], clock, weather: null, outlook: null, commute: [], story: { title: "Wildfire Moves Toward Homes Near Highway W", body: "Wardens warned on Monday that dry winds would push the WWII-era blaze toward mountain homes and ordered more crews in by nightfall." }, note: null },
    },
    "stress-morning-full": {
      type: "morning",
      data: {
        clock,
        weather: now,
        outlook: "Dangerous heat through the evening; stay indoors",
        commute: [
          { label: "WWWWWWWWWWWWWWWWWWWW", minutes: 128, typical: 95 },
          { label: "Downtown office", minutes: 44, typical: 30 },
          { label: "Soccer practice", minutes: 17, typical: 16 },
        ],
        story: { title: "Wildfire Moves Toward Homes Near Highway W", body: "Wardens warned on Monday that dry winds would push the WWII-era blaze toward mountain homes and ordered more crews in by nightfall." },
        sleep: { asleep: "Slept 11 h 58 m", detail: "Deep 2 h 46 m · REM 3 h 12 m · 10:02 PM–10:08 AM" },
        today: Array.from({ length: 9 }, (_, i) => ({ time: i ? `${i + 8}:30 AM` : "All day", title: i % 2 ? "Quarterly planning review with the whole regional team" : "Standup" })),
        // Worst case: a 140-character note and a 30-character author.
        note: { body: "Plumber comes Thursday between 8 and noon. Someone please be home to let him in and show him the leaky upstairs bathroom sink, thanks!!", byline: "Grandma Margaret Wilkinson-Wu · 10:15 PM" },
      },
    },
    "stress-commute-1": {
      type: "commute",
      data: {
        clock,
        updated: "10:58 PM",
        from: "Home",
        rows: [{ label: "Grandma's house", minutes: 128, typical: 95, via: "Dallas North Tollway and President George Bush Turnpike W", distance: "118.6 mi" }],
      },
    },
    "stress-notes-4": {
      type: "notes",
      data: {
        clock: news.data.clock,
        notes: [
          { body: "Plumber comes Thursday between 8 and noon. Someone please be home to let him in and show him the upstairs bathroom.", byline: "Mom · 9:41 PM" },
          { body: "Dinner at Grandma's on Sunday at 6. Bring the pie!", byline: "Rishabh · 7:02 PM" },
          { body: "Soccer practice moved to Wednesday 5:30 at the north field — don't forget shin guards and water.", byline: "Coach Sam · Fri" },
          { body: "Wifi password is on the fridge.", byline: "Dad · Thu" },
        ],
      },
    },
    "notes-doodle": {
      type: "notes",
      data: { clock: news.data.clock, notes: [{ body: "Love you, see you Sunday", byline: "Grandma · 9:41 PM", doodle: doodle() }] },
    },
    "notes-doodle-2": {
      type: "notes",
      data: {
        clock: news.data.clock,
        notes: [
          { body: "", byline: "Ava · 4:15 PM", doodle: doodle() },
          { body: "Dinner at 7, leftovers in the fridge", byline: "Mom · 5:12 PM" },
        ],
      },
    },
    "stress-notes-doodles-4": {
      type: "notes",
      data: {
        clock: news.data.clock,
        notes: [
          { body: "Happy birthday Ava, we are so proud of you and can't wait to celebrate this weekend!", byline: "Grandma Margaret Wilkinson-Wu · 10:15 PM", doodle: doodle() },
          { body: "Wifi password is on the fridge.", byline: "Dad · Thu" },
          { body: "", byline: "Ava · 4:15 PM", doodle: doodle() },
          { body: "Soccer practice moved to Wednesday 5:30 at the north field.", byline: "Coach Sam · Fri" },
        ],
      },
    },
    "stress-notes-long": {
      type: "notes",
      data: {
        clock: news.data.clock,
        notes: [{ body: "Remember: the car goes in for service tomorrow at 7:30 AM, so take the bus or ask for a ride. Keys are in the blue bowl by the door, and the spare is in the drawer.", byline: "Dad · 10:15 PM" }],
      },
    },
  };
}
