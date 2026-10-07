"use client";
/* eslint-disable @next/next/no-img-element -- exact panel PNGs */

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { endStoryAction, startStoryAction, storyStatusAction, turnStoryAction } from "./actions";
import ui from "../ui.module.css";
import styles from "./story.module.css";

export function StoryList({ stories }: { stories: { id: string; title: string; pages: number }[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <section className={ui.card} aria-labelledby="stories-h">
      <h2 className={ui.cardTitle} id="stories-h">
        Stories
      </h2>
      <ul className={styles.list}>
        {stories.map((s) => (
          <li key={s.id} className={styles.book}>
            <img src={`/api/story/cover/${s.id}`} alt={`Cover of ${s.title}`} width={800} height={480} className={styles.cover} />
            <div className={styles.bookInfo}>
              <strong>{s.title}</strong>
              <span className={ui.fine}>{`${s.pages} pages · ages 2–5`}</span>
              <button
                type="button"
                className={ui.btn}
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await startStoryAction(s.id);
                    if (r.error) return setError(r.error);
                    router.refresh();
                  })
                }
              >
                {pending ? "Getting the book ready…" : "Read on the frame"}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {error ? (
        <p className={ui.error} role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

/**
 * The page turner. The phone changes page at once (like a Kindle); the number goes to the server
 * in the background, and the frame, which already has every page, flips within about a second.
 * Taps made faster than the network are merged: only the latest page is sent.
 */
export function StoryReader({ title, pages, startPage, instant }: { title: string; pages: string[]; startPage: number; instant: boolean }) {
  const router = useRouter();
  const last = pages.length - 1;
  const [page, setPage] = useState(startPage);
  const [onFrame, setOnFrame] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wanted = useRef(startPage);
  const sent = useRef(startPage);
  const sending = useRef(false);
  const touch = useRef<number | null>(null);

  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      while (sent.current !== wanted.current) {
        const target = wanted.current;
        const r = await turnStoryAction(target).catch(() => ({ error: "No connection. Tap again." }) as { error?: string });
        if (r.error) {
          setError(r.error);
          break;
        }
        sent.current = target;
        setError(null);
      }
    } finally {
      sending.current = false;
    }
  }, []);

  const go = useCallback(
    (to: number) => {
      const next = Math.max(0, Math.min(last, to));
      if (next === wanted.current) return;
      wanted.current = next;
      setPage(next);
      void flush();
    },
    [last, flush],
  );

  // Preload every page so the phone never waits either.
  useEffect(() => {
    for (const src of pages) {
      const img = new Image();
      img.src = src;
    }
  }, [pages]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("button, input, textarea, select")) return;
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault(); // Space would scroll the page
        go(wanted.current + 1);
      }
      if (e.key === "ArrowLeft") go(wanted.current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  useEffect(() => {
    let stop = false;
    const check = async () => {
      const r = await storyStatusAction();
      if (stop || !r.data) return;
      if (!r.data.live) return router.refresh(); // closed (idle, or ended elsewhere)
      setOnFrame(r.data.onFrame);
    };
    check();
    const t = setInterval(() => document.visibilityState === "visible" && check(), 4000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [router]);

  return (
    <section className={styles.reader} aria-label={title}>
      <div className={styles.head}>
        <h1 className={styles.title}>{title}</h1>
        <span className={ui.fine} role="status">
          {!instant
            ? "Update the frame (Settings → Manage frame) for instant page turns; until then it follows every half minute"
            : onFrame === null
              ? ""
              : onFrame
                ? "On the frame"
                : "Opening on your frame… (up to 20 seconds)"}
        </span>
      </div>

      <button
        type="button"
        className={styles.pageBtn}
        aria-label={page < last ? "Next page" : "Last page"}
        onClick={(e) => {
          if (e.detail === 0) return go(wanted.current + 1); // Enter/Space on the picture: "Next page", as labelled
          const r = e.currentTarget.getBoundingClientRect();
          go(e.clientX - r.left < r.width * 0.35 ? wanted.current - 1 : wanted.current + 1); // left third: back
        }}
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touch.current == null) return;
          const dx = e.changedTouches[0].clientX - touch.current;
          touch.current = null;
          if (Math.abs(dx) > 40) {
            e.preventDefault(); // a swipe, not a tap
            go(wanted.current + (dx < 0 ? 1 : -1));
          }
        }}
      >
        <img src={pages[page]} alt={`Page ${page} of ${last}`} width={800} height={480} className={styles.pageImg} draggable={false} />
      </button>

      <div className={styles.controls}>
        <button type="button" className={styles.turn} onClick={() => go(wanted.current - 1)} disabled={page === 0} aria-label="Previous page">
          ‹ Back
        </button>
        <span className={styles.count}>{page === 0 ? "Cover" : `${page} of ${last}`}</span>
        <button type="button" className={styles.turn} onClick={() => go(wanted.current + 1)} disabled={page === last} aria-label="Next page">
          Next ›
        </button>
      </div>
      {error ? (
        <p className={ui.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={ui.row} style={{ justifyContent: "space-between" }}>
        <button type="button" className={ui.link} onClick={() => go(0)} disabled={page === 0}>
          Back to the cover
        </button>
        <EndStory />
      </div>
    </section>
  );
}

function EndStory() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className={ui.btnGhost}
      disabled={pending}
      onClick={() =>
        start(async () => {
          await endStoryAction();
          router.refresh();
        })
      }
    >
      {pending ? "Closing…" : "End story"}
    </button>
  );
}
