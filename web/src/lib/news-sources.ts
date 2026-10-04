/**
 * RSS sources for the Briefing (PRD §8), grouped into categories the user picks in Settings
 * (user request 2026-10-04: "only business news"). Reuters' public feeds were retired in 2020; AP has none.
 * Every feed checked live on 2026-10-04 (HTTP 200 with items).
 */
export const NEWS_CATEGORIES = [
  { id: "business", label: "Business" },
  { id: "world", label: "World" },
  { id: "us", label: "US" },
  { id: "technology", label: "Technology" },
  { id: "science", label: "Science" },
] as const;
export type NewsCategoryId = (typeof NEWS_CATEGORIES)[number]["id"];

export const NEWS_SOURCES = [
  { id: "bbc-business", label: "BBC Business", url: "https://feeds.bbci.co.uk/news/business/rss.xml", section: "Business", category: "business" },
  { id: "npr-business", label: "NPR Business", url: "https://feeds.npr.org/1006/rss.xml", section: "Business", category: "business" },
  { id: "guardian-business", label: "The Guardian · Business", url: "https://www.theguardian.com/us/business/rss", section: "Business", category: "business" },
  { id: "cnbc-business", label: "CNBC", url: "https://www.cnbc.com/id/10001147/device/rss/rss.html", section: "Business", category: "business" },
  { id: "marketwatch", label: "MarketWatch", url: "https://feeds.content.dowjones.io/public/rss/mw_topstories", section: "Markets", category: "business" },
  { id: "bbc-world", label: "BBC World", url: "https://feeds.bbci.co.uk/news/world/rss.xml", section: "World", category: "world" },
  { id: "guardian-world", label: "The Guardian · World", url: "https://www.theguardian.com/world/rss", section: "World", category: "world" },
  { id: "npr", label: "NPR News", url: "https://feeds.npr.org/1001/rss.xml", section: "US", category: "us" },
  { id: "techcrunch", label: "TechCrunch", url: "https://techcrunch.com/feed/", section: "Technology", category: "technology" },
  { id: "ars", label: "Ars Technica", url: "https://feeds.arstechnica.com/arstechnica/index", section: "Science & tech", category: "technology" },
  { id: "bbc-science", label: "BBC Science", url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", section: "Science", category: "science" },
  { id: "npr-science", label: "NPR Science", url: "https://feeds.npr.org/1019/rss.xml", section: "Science", category: "science" },
] as const;

export type NewsSourceId = (typeof NEWS_SOURCES)[number]["id"];
