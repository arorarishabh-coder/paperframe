"use client";
/* eslint-disable @next/next/no-img-element -- exact panel PNGs; next/image would re-encode them */

import { useEffect, useRef, useState } from "react";
import styles from "./home.module.css";

const ALL = [
  { id: "home", label: "Home" },
  { id: "weather", label: "Weather" },
  { id: "photos", label: "Photo" },
  { id: "portfolio", label: "Portfolio" },
  { id: "news", label: "Briefing" },
];

export type Slide = { key: string; label: string; src: string };

/**
 * Swipe (or use the buttons / arrow keys) through the pages the frame cycles, in order.
 * `slides` are the user's real rendered pages; without them, sample pages in the user's order.
 */
export function PagePreview({ slides, pages }: { slides?: Slide[]; pages?: string[] }) {
  const samples = pages?.length ? pages.map((id) => ALL.find((p) => p.id === id)).filter((p): p is (typeof ALL)[number] => !!p) : ALL;
  const PAGES: Slide[] = slides?.length ? slides : samples.map((p) => ({ key: p.id, label: p.label, src: `/api/preview/${p.id}` }));
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => setIndex(Math.round(el.scrollLeft / el.clientWidth));
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  const go = (i: number) => {
    const el = track.current;
    if (!el) return;
    const next = (i + PAGES.length) % PAGES.length;
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
  };

  return (
    <div className={styles.preview}>
      <div
        ref={track}
        className={styles.track}
        tabIndex={0}
        aria-roledescription="carousel"
        aria-label="Frame pages"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") go(index + 1);
          if (e.key === "ArrowLeft") go(index - 1);
        }}
      >
        {PAGES.map((p, i) => (
          <figure key={p.key} className={styles.slide} aria-roledescription="slide" aria-label={`${i + 1} of ${PAGES.length}: ${p.label}`}>
            <div className={styles.bezel}>
              <img
                src={p.src}
                alt={`${p.label} page as the frame shows it`}
                width={800}
                height={480}
                loading={i ? "lazy" : "eager"}
              />
            </div>
          </figure>
        ))}
      </div>
      <div className={styles.controls}>
        <button type="button" onClick={() => go(index - 1)} className={styles.arrow} aria-label="Previous page">
          ‹
        </button>
        <div className={styles.dots} role="tablist" aria-label="Choose page">
          {PAGES.map((p, i) => (
            <button key={p.key} type="button" role="tab" aria-selected={i === index} className={styles.dot} onClick={() => go(i)}>
              {p.label}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => go(index + 1)} className={styles.arrow} aria-label="Next page">
          ›
        </button>
      </div>
    </div>
  );
}
