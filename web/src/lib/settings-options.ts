/** Choices shared by the Settings form (client) and its server-side validation. */
export const PAGES = ["home", "weather", "photos", "portfolio", "news", "notes", "commute"] as const;
export const PAGE_LABELS: Record<(typeof PAGES)[number], string> = { home: "Home", weather: "Weather", photos: "Photos", portfolio: "Portfolio", news: "Briefing", notes: "Notes", commute: "Commute" };
export const TONES = ["warm", "playful", "calm", "practical"] as const;
export const QUOTE_STYLES = [
  { id: "motivating", label: "Motivating" },
  { id: "romantic", label: "Romantic" },
  { id: "mixed", label: "A mix" },
] as const;
