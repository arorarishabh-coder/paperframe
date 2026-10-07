import Link from "next/link";
import styles from "./kids.module.css";

/** The Kids section: routine charts and picture-book stories. */
export function KidsTabs({ active }: { active: "routines" | "stories" }) {
  return (
    <nav className={styles.tabs} aria-label="Kids">
      <Link href="/app/routines" className={styles.tab} aria-current={active === "routines" ? "page" : undefined}>
        Routines
      </Link>
      <Link href="/app/story" className={styles.tab} aria-current={active === "stories" ? "page" : undefined}>
        Stories
      </Link>
    </nav>
  );
}
