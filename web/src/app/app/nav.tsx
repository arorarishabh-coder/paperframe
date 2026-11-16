"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./app.module.css";

const SECTIONS = [
  { href: "/app", label: "Home" },
  { href: "/app/photos", label: "Photos" },
  { href: "/app/portfolio", label: "Portfolio" },
  { href: "/app/news", label: "News" },
  { href: "/app/notes", label: "Notes" },
  { href: "/app/meds", label: "Meds" },
  { href: "/app/routines", label: "Kids", also: "/app/story" }, // routines + stories
  { href: "/app/settings", label: "Settings" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className={styles.nav} aria-label="Sections">
      {SECTIONS.map((s) => {
        const active = s.href === "/app" ? path === "/app" : path.startsWith(s.href) || ("also" in s && !!s.also && path.startsWith(s.also));
        return (
          <Link key={s.href} href={s.href} className={styles.navLink} aria-current={active ? "page" : undefined}>
            {s.label}
          </Link>
        );
      })}
    </nav>
  );
}
