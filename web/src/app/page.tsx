/* eslint-disable @next/next/no-img-element -- the frame preview is the exact panel PNG */
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import styles from "./login/login.module.css";

export const metadata = { title: "Paperframe", description: "A calm e-ink wall frame for your family's day: calendar, notes, photos, weather and news." };

/**
 * The public home page (Google and Microsoft require one for sign-in apps). Signed-in people go
 * straight to the app.
 */
export default async function Home() {
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  if (user) redirect("/app");
  return (
    <main className={styles.page}>
      <div className={styles.frame} aria-hidden="true">
        <img src="/api/preview/home" alt="" width={800} height={480} />
      </div>
      <section className={styles.panel}>
        <h1 className={styles.title}>Paperframe</h1>
        <p className={styles.lede}>
          A calm e-ink frame for the wall. It shows your family&apos;s day: calendar events, notes and drawings from loved ones, photos, weather, drive times and a short news
          briefing. You set it up from this app.
        </p>
        <p className={styles.lede}>
          Calendars are read-only. If you connect Google Calendar or Microsoft 365, Paperframe shows your events on the frame and never changes them.
        </p>
        <hr className="rule" />
        <Link href="/login" className={styles.fine} style={{ fontSize: 17, color: "var(--ink)", textDecoration: "underline", textUnderlineOffset: 3 }}>
          Sign in
        </Link>
        <p className={styles.fine}>
          Private: invited accounts only. <Link href="/privacy">Privacy policy</Link>
        </p>
      </section>
    </main>
  );
}
