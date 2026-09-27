"use client";

import { useEffect, useRef, useState } from "react";
import ui from "../ui.module.css";
import styles from "./news.module.css";

export type Story = {
  url: string;
  source: string;
  section: string | null;
  title: string;
  extract: string | null;
  summary: string | null;
  published_at: string | null;
};

function ago(iso: string | null) {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}

export function NewsList({ stories }: { stories: Story[] }) {
  const [open, setOpen] = useState<Story | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  return (
    <>
      <ul className={styles.list}>
        {stories.map((s) => (
          <li key={s.url}>
            <button type="button" className={styles.item} onClick={() => setOpen(s)}>
              <span className={styles.meta}>
                {[s.section, s.source, ago(s.published_at)].filter(Boolean).join(" · ")}
              </span>
              <span className={styles.title}>{s.title}</span>
              {s.extract ? <span className={styles.extract}>{s.extract}</span> : null}
            </button>
          </li>
        ))}
      </ul>

      {/* Native <dialog>: focus trap, Esc to close and backdrop come for free. */}
      <dialog ref={dialog} className={styles.dialog} onClose={() => setOpen(null)} aria-labelledby="story-title">
        {open ? (
          <article className={styles.story}>
            <span className={styles.meta}>{[open.section, open.source, ago(open.published_at)].filter(Boolean).join(" · ")}</span>
            <h2 id="story-title" className={styles.storyTitle}>
              {open.title}
            </h2>
            {open.summary ? (
              <>
                <span className="label">Summary</span>
                <p className={styles.summary}>{open.summary}</p>
              </>
            ) : (
              <p className={styles.summary}>{open.extract ?? "No summary available."}</p>
            )}
            <hr className="rule" />
            <div className={ui.row} style={{ justifyContent: "space-between" }}>
              <a href={open.url} target="_blank" rel="noopener noreferrer" className={ui.link}>
                Read the full story at {open.source}
              </a>
              <button type="button" className={ui.btnGhost} onClick={() => setOpen(null)}>
                Close
              </button>
            </div>
          </article>
        ) : null}
      </dialog>
    </>
  );
}
