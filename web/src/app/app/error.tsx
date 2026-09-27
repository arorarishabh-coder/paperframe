"use client";

import ui from "./ui.module.css";

/** Shown when a screen fails to load (e.g. the database is briefly unreachable). */
export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className={ui.page}>
      <section className={ui.card} role="alert">
        <h1 className={ui.cardTitle}>This page didn&apos;t load</h1>
        <p className={ui.help}>Something went wrong on our side. Your data is safe. Try again, or come back in a minute.</p>
        <div className={ui.row}>
          <button type="button" className={ui.btn} onClick={reset}>
            Try again
          </button>
          <a className={ui.link} href="/app">
            Go to Home
          </a>
        </div>
      </section>
    </div>
  );
}
