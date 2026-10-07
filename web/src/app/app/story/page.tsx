import { requirePageUser } from "@/lib/auth";
import { getLibrary, getStory, isLive } from "@/lib/story";
import { createAdminClient } from "@/lib/supabase/admin";
import { STORIES, storyById } from "@/render/story";
import { STORY_ART_VERSION } from "@/render/story/parts";
import { ensureSettings } from "@/lib/settings";
import { StoryList, StoryReader } from "./reader";
import { KidsTabs } from "../kids-tabs";
import ui from "../ui.module.css";

export const metadata = { title: "Story time · Paperframe" };
export const dynamic = "force-dynamic";

export default async function StoryPage() {
  const { user } = await requirePageUser();
  // While the owner is here, the frame checks in every 20 s, so "Read on the frame" opens quickly.
  await createAdminClient().from("devices").update({ fast_poll_until: new Date(Date.now() + 15 * 60_000).toISOString() }).eq("user_id", user.id);
  const session = await getStory(user.id);
  const book = session && isLive(session) ? storyById(session.story_id) : null;

  if (book && session) {
    // The book's pages exactly as the frame shows them (short-lived links to the owner's renders).
    const db = createAdminClient();
    const { data: rows } = await db.from("rendered_pages").select("item_id, image_path").eq("user_id", user.id).eq("page", "story").like("item_id", `${session.story_id}-%`).order("item_id");
    const { data: signed } = rows?.length ? await db.storage.from("renders").createSignedUrls(rows.map((r) => r.image_path), 3600) : { data: [] };
    const urlOf = new Map((signed ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl as string]));
    const byId = new Map((rows ?? []).map((r) => [r.item_id as string, urlOf.get(r.image_path as string) ?? ""]));
    const pages = book.pages.map((_, i) => byId.get(`${session.story_id}-${String(i).padStart(2, "0")}`) ?? "");
    // Older frame software follows turns only every half minute: say so instead of "opening…" forever.
    const { data: dev } = await db.from("devices").select("agent_version").eq("user_id", user.id).order("last_sync_at", { ascending: false }).limit(1).maybeSingle();
    const v = String(dev?.agent_version ?? "0").split(".").map(Number);
    const instant = v[0] > 0 || v[1] > 2 || (v[1] === 2 && (v[2] ?? 0) >= 3);
    return (
      <div className={ui.page}>
        <StoryReader title={book.title} pages={pages} startPage={session.page} instant={instant} />
      </div>
    );
  }

  const library = await getLibrary(user.id);
  const tz = (await ensureSettings(user.id)).timezone || "America/Chicago";
  return (
    <div className={ui.page}>
      <section>
        <h1 className={ui.title}>Kids</h1>
        <p className={ui.lede}>Read a picture book on the frame. Turn the pages from here, like a book: tap Next, tap the picture, or swipe.</p>
      </section>
      <KidsTabs active="stories" />
      <StoryList
        artVersion={STORY_ART_VERSION}
        stories={Object.values(STORIES).map((s) => {
          const rec = library.find((l) => l.story_id === s.id);
          return {
            id: s.id,
            title: s.title,
            blurb: s.blurb,
            pages: s.pages.length - 1,
            timesRead: rec?.times_read ?? 0,
            lastRead: rec ? new Date(rec.last_read_at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: tz }) : null,
            lastPage: rec?.last_page ?? 0,
          };
        })}
      />
    </div>
  );
}
