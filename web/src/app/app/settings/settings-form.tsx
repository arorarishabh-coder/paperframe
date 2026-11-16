"use client";

import { useState, useTransition } from "react";
import { NEWS_CATEGORIES, NEWS_SOURCES } from "@/lib/news-sources";
import { PAGE_LABELS, QUOTE_STYLES, TONES } from "@/lib/settings-options";
import { findPlaces, saveSettings, type Place, type SettingsInput } from "./actions";
import ui from "../ui.module.css";

export function SettingsForm({ initial, timezones }: { initial: SettingsInput; timezones: string[] }) {
  const [s, setS] = useState<SettingsInput>(initial);
  const [saved, setSaved] = useState(initial);
  const [msg, setMsg] = useState<{ error?: string; ok?: string } | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof SettingsInput>(k: K, v: SettingsInput[K]) => {
    setMsg(null);
    setS((prev) => ({ ...prev, [k]: v }));
  };
  const dirty = JSON.stringify(s) !== JSON.stringify(saved);

  const move = (i: number, d: -1 | 1) => {
    const order = [...s.page_order];
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    set("page_order", order);
  };
  const togglePage = (p: string) => set("pages_enabled", s.pages_enabled.includes(p) ? s.pages_enabled.filter((x) => x !== p) : [...s.pages_enabled, p]);
  const toggleSource = (id: string) => set("news_sources", s.news_sources.includes(id) ? s.news_sources.filter((x) => x !== id) : [...s.news_sources, id]);
  // A category switch turns all of its sources on or off at once.
  const sourcesOf = (cat: string) => NEWS_SOURCES.filter((n) => n.category === cat).map((n) => n.id as string);
  const catState = (cat: string) => {
    const on = sourcesOf(cat).filter((id) => s.news_sources.includes(id)).length;
    return on === 0 ? "off" : on === sourcesOf(cat).length ? "on" : "some";
  };
  const toggleCategory = (cat: string) => {
    const ids = sourcesOf(cat);
    set("news_sources", catState(cat) === "off" ? [...new Set([...s.news_sources, ...ids])] : s.news_sources.filter((x) => !ids.includes(x)));
  };

  function save() {
    setMsg(null);
    start(async () => {
      const r = await saveSettings(s);
      if (r.error) setMsg({ error: r.error });
      else {
        setSaved(s);
        setMsg({ ok: "Saved. Your frame picks this up at its morning check-in." });
      }
    });
  }

  return (
    <>
      <section className={ui.card} aria-labelledby="loc-h">
        <h2 id="loc-h" className={ui.cardTitle}>
          Location &amp; units
        </h2>
        <CityPicker
          city={s.city}
          onPick={(p) => {
            setMsg(null);
            setS((prev) => ({ ...prev, city: p.label, lat: p.lat, lon: p.lon, timezone: p.timezone && timezones.includes(p.timezone) ? p.timezone : prev.timezone }));
          }}
        />
        <div className={ui.grid2}>
          <label className={ui.field}>
            <span className={ui.fieldLabel}>Temperature</span>
            <select className={ui.select} value={s.units} onChange={(e) => set("units", e.target.value as SettingsInput["units"])}>
              <option value="imperial">°F (Fahrenheit)</option>
              <option value="metric">°C (Celsius)</option>
            </select>
          </label>
          <label className={ui.field}>
            <span className={ui.fieldLabel}>Weather picture</span>
            <select className={ui.select} value={s.weather_art} onChange={(e) => set("weather_art", e.target.value as SettingsInput["weather_art"])}>
              <option value="cat">Weather cat (dresses for the weather)</option>
              <option value="icon">Classic icon</option>
            </select>
          </label>
          <label className={ui.field}>
            <span className={ui.fieldLabel}>Time zone</span>
            <select className={ui.select} value={s.timezone} onChange={(e) => set("timezone", e.target.value)}>
              {timezones.map((tz) => (
                <option key={tz} value={tz}>
                  {tz.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className={ui.card} aria-labelledby="pages-h">
        <h2 id="pages-h" className={ui.cardTitle}>
          Pages
        </h2>
        <p className={ui.help}>The frame shows these in order. Untick a page to skip it.</p>
        <div className={ui.list}>
          {s.page_order.map((p, i) => {
            const label = PAGE_LABELS[p as keyof typeof PAGE_LABELS] ?? p;
            return (
              <div key={p} className={ui.listRow}>
                <label className={`${ui.check} ${ui.grow}`}>
                  <input type="checkbox" checked={s.pages_enabled.includes(p)} onChange={() => togglePage(p)} />
                  {label}
                </label>
                <button type="button" className={ui.btnSmall} onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${label} up`}>
                  ↑
                </button>
                <button type="button" className={ui.btnSmall} onClick={() => move(i, 1)} disabled={i === s.page_order.length - 1} aria-label={`Move ${label} down`}>
                  ↓
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section className={ui.card} aria-labelledby="timing-h">
        <h2 id="timing-h" className={ui.cardTitle}>
          Timing
        </h2>
        <label className={ui.check}>
          <input type="checkbox" checked={s.auto_advance} onChange={(e) => set("auto_advance", e.target.checked)} />
          Move to the next page automatically
        </label>
        <label className={ui.check}>
          <input type="checkbox" checked={s.word_between} disabled={!s.pages_enabled.includes("word")} onChange={(e) => set("word_between", e.target.checked)} />
          Show a new word between every page (with {s.page_dwell_sec}-second pages, a word every {s.page_dwell_sec * 2 >= 60 ? `${(s.page_dwell_sec * 2) / 60} min` : `${s.page_dwell_sec * 2} s`}; other pages come round half as often)
        </label>
        <div className={ui.grid2}>
          <label className={ui.field}>
            <span className={ui.fieldLabel}>Seconds on each page: {s.page_dwell_sec}</span>
            <input type="range" min={30} max={120} step={5} value={s.page_dwell_sec} disabled={!s.auto_advance} onChange={(e) => set("page_dwell_sec", Number(e.target.value))} />
          </label>
          <label className={ui.field}>
            <span className={ui.fieldLabel}>Change the photo every (minutes)</span>
            <input className={ui.input} type="number" min={1} max={240} value={s.photo_interval_min} onChange={(e) => set("photo_interval_min", Number(e.target.value))} />
          </label>
        </div>
        <label className={ui.check}>
          <input type="checkbox" checked={s.quiet_enabled} onChange={(e) => set("quiet_enabled", e.target.checked)} />
          Quiet hours: pages stay put and the screen doesn&apos;t flash (the clock keeps time)
        </label>
        {s.quiet_enabled ? (
          <div className={ui.row}>
            <label className={ui.field}>
              <span className={ui.fieldLabel}>From</span>
              <input className={ui.input} type="time" value={s.quiet_start} onChange={(e) => set("quiet_start", e.target.value)} />
            </label>
            <label className={ui.field}>
              <span className={ui.fieldLabel}>Until</span>
              <input className={ui.input} type="time" value={s.quiet_end} onChange={(e) => set("quiet_end", e.target.value)} />
            </label>
          </div>
        ) : null}
      </section>

      <section className={ui.card} aria-labelledby="cap-h">
        <h2 id="cap-h" className={ui.cardTitle}>
          Photo captions
        </h2>
        <div className={ui.grid2}>
          <label className={ui.field}>
            <span className={ui.fieldLabel}>Style</span>
            <select className={ui.select} value={s.quote_style} onChange={(e) => set("quote_style", e.target.value as SettingsInput["quote_style"])}>
              {QUOTE_STYLES.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label}
                </option>
              ))}
            </select>
          </label>
          <label className={ui.field}>
            <span className={ui.fieldLabel}>Tone</span>
            <select className={ui.select} value={s.ai_tone} onChange={(e) => set("ai_tone", e.target.value)}>
              {TONES.map((t) => (
                <option key={t} value={t}>
                  {t[0].toUpperCase() + t.slice(1)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className={ui.card} aria-labelledby="news-h">
        <h2 id="news-h" className={ui.cardTitle}>
          News categories
        </h2>
        <p className={ui.help}>The Briefing, the Home and Morning top story, and the News tab use only the categories you pick.</p>
        <div style={{ display: "grid", gap: 16 }}>
          {NEWS_CATEGORIES.map((c) => (
            <fieldset key={c.id} style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 8 }}>
              <label className={ui.check} style={{ fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={catState(c.id) !== "off"}
                  ref={(el) => {
                    if (el) el.indeterminate = catState(c.id) === "some";
                  }}
                  onChange={() => toggleCategory(c.id)}
                  aria-label={`${c.label} news`}
                />
                {c.label}
              </label>
              <div className={ui.grid2} style={{ paddingLeft: 28 }}>
                {NEWS_SOURCES.filter((n) => n.category === c.id).map((n) => (
                  <label key={n.id} className={ui.check}>
                    <input type="checkbox" checked={s.news_sources.includes(n.id)} onChange={() => toggleSource(n.id)} />
                    {n.label}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      </section>

      <div className={ui.sticky}>
        <button type="button" className={ui.btn} onClick={save} disabled={pending || !dirty}>
          {pending ? "Saving…" : "Save settings"}
        </button>
        {msg?.error ? (
          <p className={ui.error} role="alert">
            {msg.error}
          </p>
        ) : msg?.ok ? (
          <p className={ui.ok} role="status">
            {msg.ok}
          </p>
        ) : dirty ? (
          <p className={ui.fine}>You have unsaved changes.</p>
        ) : null}
      </div>
    </>
  );
}

function CityPicker({ city, onPick }: { city: string | null; onPick: (p: Place) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function search() {
    setError(null);
    start(async () => {
      const r = await findPlaces(q);
      if (r.error) setError(r.error);
      else setResults(r.data ?? []);
    });
  }

  return (
    <div className={ui.field}>
      <span className={ui.fieldLabel}>City for weather</span>
      <p className={ui.help}>{city ? `Currently: ${city}` : "Not set yet. The weather page needs a city."}</p>
      <div className={ui.row} role="search">
        <input
          className={ui.input}
          style={{ flex: 1 }}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (q.trim().length >= 2) search();
            }
          }}
          placeholder="Search for a city"
          aria-label="Search for a city"
        />
        <button type="button" className={ui.btnGhost} onClick={search} disabled={pending || q.trim().length < 2}>
          {pending ? "Searching…" : "Search"}
        </button>
      </div>
      {error ? (
        <p className={ui.error} role="alert">
          {error}
        </p>
      ) : null}
      {results ? (
        results.length ? (
          <div className={ui.list}>
            {results.map((p) => (
              <div key={`${p.lat},${p.lon}`} className={ui.listRow}>
                <span className={ui.grow}>{p.label}</span>
                <button
                  type="button"
                  className={ui.btnSmall}
                  onClick={() => {
                    onPick(p);
                    setResults(null);
                    setQ("");
                  }}
                >
                  Use this
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className={ui.fine}>No places match &ldquo;{q}&rdquo;. Try a nearby larger city.</p>
        )
      ) : null}
    </div>
  );
}
