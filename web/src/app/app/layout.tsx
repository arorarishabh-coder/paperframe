import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ensureSettings } from "@/lib/settings";
import { isAllowed } from "@/lib/access";
import { Nav } from "./nav";
import styles from "./app.module.css";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Middleware already guards /app; this is the second lock in case a route is ever excluded from it.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/app");
  if (!(await isAllowed(user.email))) redirect("/auth/denied"); // invite-only (D6)
  await ensureSettings(user.id); // every account starts with its own default settings

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <a href="/app" className={styles.brand}>
          Paperframe
        </a>
        <Nav />
        <form action="/auth/signout" method="post">
          <button type="submit" className={styles.signout}>
            Sign out
          </button>
        </form>
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  );
}
