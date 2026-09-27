import { createClient } from "@/lib/supabase/server";
import { PagePreview } from "./page-preview";
import styles from "./home.module.css";

export const metadata = { title: "Home · Paperframe" };

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const name = (user?.user_metadata?.full_name as string | undefined)?.split(" ")[0];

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
        <p className={styles.deviceState}>No frame connected yet.</p>
        <p className={styles.deviceHelp}>
          When your Pi starts up it shows a 6-digit code. You&apos;ll enter it here once the device connection is built (next step).
        </p>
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
