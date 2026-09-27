"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { refreshMyWeather } from "./live-actions";
import styles from "./home.module.css";

/** PRD §5 PWA extras: the longer AI note and a force-refresh (QA-67). */
export function WeatherCard({ city, weather }: { city: string | null; weather: { outlook: string | null; brief: string | null; fetchedAt: string } | null }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <section className={styles.device} aria-labelledby="wx-h">
      <div className="label" id="wx-h">
        Weather{city ? ` · ${city.split(",")[0]}` : ""}
      </div>
      {!city ? (
        <p className={styles.deviceHelp}>
          <Link href="/app/settings" className={styles.link}>
            Set your city
          </Link>{" "}
          to add weather to your frame.
        </p>
      ) : weather ? (
        <>
          {weather.outlook ? <p className={styles.deviceState}>{weather.outlook}</p> : null}
          {weather.brief ? <p className={styles.deviceHelp}>{weather.brief}</p> : null}
          <p className={styles.note}>Updated {new Date(weather.fetchedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</p>
        </>
      ) : (
        <p className={styles.deviceHelp}>The forecast for {city.split(",")[0]} arrives with the next update.</p>
      )}
      {city ? (
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.link}
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await refreshMyWeather();
                setMsg(r.error ?? "Updated. Your frame redraws within a minute.");
              })
            }
          >
            {pending ? "Refreshing…" : "Refresh weather"}
          </button>
          {msg && !pending ? (
            <span className={styles.deviceHelp} role="status">
              {msg}
            </span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
