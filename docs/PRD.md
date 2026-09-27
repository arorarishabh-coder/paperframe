# PRD — Paperframe v1

## 1. Vision
A wall/desk e-ink frame that slowly pages through weather, personal photos + captions, a portfolio snapshot, and news. A PWA/website is the only rich UI: login, configure, upload, swipe-preview. The panel is a beautiful, low-power renderer.

## 2. Users
Single household user (you). Google account. One claimed device in v1.

## 3. Platforms
| Piece | Tech |
|---|---|
| Web + PWA | Next.js on Vercel *(chosen 2026-09-26)*. Installable, offline shell. |
| Auth | Supabase Auth, Google OAuth. |
| DB | Supabase Postgres + RLS. |
| Photos | Supabase Storage (original + processed panel bitmap). *Changed from Cloudflare R2 on 2026-09-26.* |
| AI | Server-side only (OpenAI or xAI). Never on the Pi. |
| Device agent | Raspberry Pi OS Lite, Python 3.11+, systemd. Pillow + Waveshare / IT8951 driver. |
| Quotes / weather / markets / RSS | Server jobs; device only downloads finished page bitmaps or a compact layout JSON + assets. |

Preferred render path: server renders a PNG at panel native resolution → device displays it. That keeps fonts, dithering, and layout consistent.

## 4. Device behavior
- Boot → Wi-Fi (wpa from first-run captive or pre-imaged) → register device_id → poll `GET /api/device/sync`.
- Pages: weather | photos | portfolio | news in user order.
- Vertical navigation: next/prev page (button or 30–120 s auto-advance, user-set).
- Horizontal navigation: next photo / next news card / next ticker page.
- Refresh policy: partial when the driver allows; full refresh every N updates to clear ghosting (default 8).
- Sleep between polls. LED off. Last frame stays on glass with power cut.
- Config from server: page order, intervals, photo dwell (10–15 min default), pinned photo, location, units, quiet hours.

## 5. Page 1 — Weather
**Data**
- Open-Meteo (no key, non-commercial): current, hourly (next 24), daily (10 days), AQI from Open-Meteo Air Quality.
- Geocode: Open-Meteo Geocoding from city string; or lat/lon from PWA.

**Layout** (7.5″ 800×480 landscape reference; scale for 10.3″)
- Top bar: city, updated time, condition icon (1-bit).
- Hero: current temp (huge), feels-like, AQI badge (Good / Moderate / …).
- Row: next 12 hours as sparklines + temps.
- Block: 10-day hi/lo + precip %.
- Bottom 20%: AI brief ≤ 60 words, cached 6 hours. Tone: practical, local, one sentence on dress / outdoor / air.

**PWA extras:** change city, °F/°C, force refresh, read longer AI note.

## 6. Page 2 — Photos + line
- 75% image, 25% caption band.
- User uploads from PWA (multi). Max 20 MB original; server downscales, dithers to panel profile, stores the storage object paths. *(Supabase Storage; was R2.)*
- Cycle every `photo_interval_sec` (default 720–900). Pin one photo = interval ignored.
- Caption: AI, one line + optional 2-line wrap. Motivating / romantic / warm. Must fit the photo (people vs landscape vs food). Never reuse a caption ID for that user. Pool of ≥ 200 templates + generated. Store caption_id ↔ photo_id history.
- User can rewrite caption in PWA and lock it.

## 7. Page 3 — Portfolio
- User enters rows: ticker, shares, cost basis (optional), account label.
- Quotes: Finnhub free (fallback Yahoo chart API). Job at 16:10 America/New_York weekdays + on-demand.
- Panel: total value, day P/L $, day P/L %; list top 15 (or 15–30 on 10″) ticker / last / Δ%; side strip: SPY, QQQ, DIA, VIX day %; bottom 2–3 market headlines from Finnhub market news or Reuters business RSS.
- Not advice. Tiny disclaimer on PWA only.
- No brokerage OAuth in v1. Schema leaves `connection_provider` nullable for SnapTrade later.

## 8. Page 4 — News
Ingest RSS every 20 min:
- Reuters top / business (legacy feed URLs; fallback if 404)
- BBC World https://feeds.bbci.co.uk/news/world/rss.xml
- AP / NPR / Guardian world
- TechCrunch https://techcrunch.com/feed/
- Ars https://feeds.arstechnica.com/arstechnica/index

Dedup by URL + title similarity. Keep 40 items.
Panel card: dithered thumb if enclosure exists, else monogram; headline; 60–90 word extract/summary.
AI summary popup is PWA-only. Tap card → modal, 120–180 word summary + source link. Cache by URL.
Horizontal swipe on panel = next story. Vertical = leave page.

## 9. PWA / website functionality
Must work as installed PWA and as desktop site.

- **Auth** — "Continue with Google." Client ID/secret pasted into Supabase. Session cookie; RLS by `auth.uid()`.
- **Home** — Device status: online / last sync / battery if any / current page. "Push now." Preview of the four pages as they will look (same renderer).
- **Settings** — Location, units, timezone; page enable/order; auto-advance on/off + seconds per page; photo interval + pin; quiet hours; quote style (motivating / romantic / mixed); news sources checklist; default AI tone.
- **Photos** — Grid, upload, delete, reorder, pin, edit caption, regenerate caption.
- **Portfolio** — CRUD lots, hide tickers, refresh quotes.
- **News** — Feed list, open summary modal (the "popup").
- **Device** — Claim with 6-digit code; rename, unclaim, download last logs.
- **Account** — Logout, delete account (wipes stored photos + rows).

PWA swipe: up/down pages, left/right items — mirrors the intended panel language so you can demo without hardware.

## 10. APIs (minimum)
Device (token auth):
- `POST /api/device/register`
- `GET /api/device/sync` → `{ pages: [{ type, image_url, etag, dwell_sec }], config }`
- `POST /api/device/ack`

User (Google session):
- CRUD photos, portfolio, settings, news preferences
- `POST /api/ai/weather-brief`
- `POST /api/ai/caption`
- `POST /api/ai/news-summary`
- `POST /api/device/claim`

Jobs (cron): weather 30 min, quotes EOD, RSS 20 min, render dirty pages.

## 11. Design system (e-ink)
- Paper white / ink black. If 7-color: muted red only for down-markets and AQI bad; never rainbow UI.
- Type: one grotesque (e.g. Atkinson Hyperlegible or IBM Plex) + one serif for quotes.
- Huge numbers, sparse rules, generous margin, 8px grid.
- Icons as 1-bit glyphs, not Material color icons.
- Weather sparkline = 1 px bars.
- Photo band: thin rule, quote centered, attribution none (original lines).
- No drop shadows, no gradients.

## 12. Non-goals v1
Broker OAuth, multi-user families, notifications, video, on-panel webview, billing, iOS native app.

## 13. v1 success
You can install the PWA, sign in with Google, claim a Pi, upload 5 photos, add 10 tickers, and the panel cycles four designed pages by Sunday night.
