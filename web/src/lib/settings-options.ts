/** Choices shared by the Settings form (client) and its server-side validation. */
export const PAGES = ["morning", "agenda", "day", "meds", "home", "world", "weather", "photos", "portfolio", "sports", "events", "news", "word", "notes", "commute", "reminders"] as const;
export const PAGE_LABELS: Record<(typeof PAGES)[number], string> = { morning: "Morning (5–9 AM)", agenda: "Agenda (calendar)", day: "My Day (calendar + email tasks)", world: "World Clock", word: "Word of the day", meds: "Medicines", home: "Home", weather: "Weather", photos: "Photos", portfolio: "Portfolio", sports: "Sports", events: "Local events", news: "Briefing", notes: "Notes", commute: "Commute", reminders: "Reminders (iPhone)" };
export const TONES = ["warm", "playful", "calm", "practical"] as const;
export const QUOTE_STYLES = [
  { id: "motivating", label: "Motivating" },
  { id: "romantic", label: "Romantic" },
  { id: "mixed", label: "A mix" },
] as const;
