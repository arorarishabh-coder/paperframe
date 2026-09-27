import { createClient } from "@/lib/supabase/server";
import { FrameCard, type Frame } from "./frame-card";
import { PagePreview } from "./page-preview";
import styles from "./home.module.css";

export const metadata = { title: "Home · Paperframe" };

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const name = (user?.user_metadata?.full_name as string | undefined)?.split(" ")[0];
  // RLS returns only this user's frames, and only the safe columns.
  const { data: frames } = await supabase
    .from("devices")
    .select("id, name, last_sync_at, current_page, agent_version")
    .order("claimed_at", { ascending: false })
    .limit(1);
  const frame = (frames?.[0] as Frame | undefined) ?? null;

  return (
    <div className={styles.home}>
      <section>
        <h1 className={styles.title}>{name ? `Hello, ${name}` : "Your frame"}</h1>
        <p className={styles.sub}>Signed in as {user?.email}</p>
      </section>

      <section className={styles.device} aria-labelledby="device-h">
        <div className="label" id="device-h">
          Frame
        </div>
        <FrameCard frame={frame} />
      </section>

      <section aria-labelledby="preview-h">
        <div className={styles.sectionHead}>
          <div className="label" id="preview-h">
            Preview
          </div>
          <span className={styles.note}>Sample data until live weather, quotes and news are connected</span>
        </div>
        <PagePreview />
      </section>
    </div>
  );
}
