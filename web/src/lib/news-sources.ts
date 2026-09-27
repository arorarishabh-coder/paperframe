/** RSS sources for the Briefing (PRD §8). Reuters' public feeds were retired in 2020; AP has none. */
export const NEWS_SOURCES = [
  { id: "bbc-world", label: "BBC World", url: "https://feeds.bbci.co.uk/news/world/rss.xml", section: "World" },
  { id: "npr", label: "NPR News", url: "https://feeds.npr.org/1001/rss.xml", section: "US" },
  { id: "guardian-world", label: "The Guardian · World", url: "https://www.theguardian.com/world/rss", section: "World" },
  { id: "techcrunch", label: "TechCrunch", url: "https://techcrunch.com/feed/", section: "Technology" },
  { id: "ars", label: "Ars Technica", url: "https://feeds.arstechnica.com/arstechnica/index", section: "Science & tech" },
] as const;

export type NewsSourceId = (typeof NEWS_SOURCES)[number]["id"];
