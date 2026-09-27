import { requirePageUser } from "@/lib/auth";
import { NEWS_SOURCES } from "@/lib/news-sources";
import { createAdminClient } from "@/lib/supabase/admin";
import { NewsList, type Story } from "./news-list";
import ui from "../ui.module.css";

export const metadata = { title: "News · Paperframe" };

export default async function NewsPage() {
  const { supabase } = await requirePageUser();
  const { data: prefs } = await supabase.from("news_prefs").select("source, enabled");
  const off = new Set((prefs ?? []).filter((p) => !p.enabled).map((p) => p.source));
  const enabled = NEWS_SOURCES.filter((s) => !off.has(s.id));
  const label = new Map(NEWS_SOURCES.map((s) => [s.id as string, s.label as string]));

  const { data: items } = enabled.length
    ? await supabase
        .from("news_items")
        .select("url, source, section, title, extract, feed_description, published_at")
        .in("source", enabled.map((s) => s.id))
        .order("published_at", { ascending: false, nullsFirst: false })
        .limit(40)
    : { data: [] };

  // Longer AI summaries are cached server-side by URL (written by the news job in Phase 3).
  const keys = (items ?? []).map((i) => `news:${i.url}`);
  const { data: summaries } = keys.length ? await createAdminClient().from("ai_cache").select("key, value").in("key", keys) : { data: [] };
  const summaryBy = new Map((summaries ?? []).map((s) => [s.key, s.value]));

  const stories: Story[] = (items ?? []).map((i) => ({
    url: i.url,
    source: label.get(i.source) ?? i.source,
    section: i.section,
    title: i.title,
    extract: i.extract ?? i.feed_description,
    summary: summaryBy.get(`news:${i.url}`) ?? null,
    published_at: i.published_at,
  }));

  return (
    <div className={ui.page}>
      <section>
        <h1 className={ui.title}>News</h1>
        <p className={ui.lede}>
          The latest from {enabled.length ? enabled.map((s) => s.label).join(", ") : "no sources"}. The frame&apos;s Briefing shows three at a time. Change sources in Settings.
        </p>
      </section>
      {!enabled.length ? (
        <section className={ui.card}>
          <p className={ui.help}>All news sources are switched off. Turn at least one on in Settings to fill the Briefing.</p>
        </section>
      ) : stories.length ? (
        <NewsList stories={stories} />
      ) : (
        <section className={ui.card}>
          <p className={ui.help}>No stories yet. Headlines arrive once the news feed is connected; it refreshes every 20 minutes.</p>
        </section>
      )}
    </div>
  );
}
