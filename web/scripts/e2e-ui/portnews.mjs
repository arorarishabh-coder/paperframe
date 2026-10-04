// Portfolio + News screens: holdings CRUD, totals once quoted, hide; stories, source filter, summary popup.
// Creates temporary accounts/data and removes them. Screenshots go to web/out/e2e-*.png.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { chromium } from "playwright-core";
import { signInTestUser } from "../lib/test-session.mjs";

const WEB = path.resolve(process.cwd()) + "/";
const req = createRequire(WEB + "package.json");
const { createClient } = req("@supabase/supabase-js");
const { createServerClient } = req("@supabase/ssr");
const WebSocket = req("ws");
const env = Object.fromEntries(
  fs.readFileSync(WEB + ".env.local", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const SHOTS = path.join(process.cwd(), "out") + "/e2e-";
const BASE = process.env.E2E_BASE || "http://127.0.0.1:3002";
const U = env.NEXT_PUBLIC_SUPABASE_URL;
const realtime = { transport: WebSocket };
const admin = createClient(U, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false }, realtime });
let pass = 0;
let fail = 0;
const check = (n, ok, d = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${d ? `  (${d})` : ""}`);
};
const stamp = Date.now().toString(36);
const users = [];
const emails = [];
async function user(tag) {
  const email = `e2e-pn-${tag}-${stamp}@paperframe.invalid`;
  const password = `Pf-${Math.random()}-X!`;
  await admin.from("allowed_emails").insert({ email, note: "e2e (temporary)" });
  emails.push(email);
  const { data } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  users.push(data.user.id);
  const jar = new Map();
  const ssr = createServerClient(U, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { realtime, cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => jar.set(name, value)) } });
  await signInTestUser(admin, ssr, email);
  return { id: data.user.id, ssr, cookies: [...jar].map(([name, value]) => ({ name, value, domain: "127.0.0.1", path: "/" })) };
}
const TEST_URLS = [`https://example.invalid/e2e-${stamp}-1`, `https://example.invalid/e2e-${stamp}-2`, `https://example.invalid/e2e-${stamp}-3`];

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe" });
try {
  const owner = await user("owner");
  const other = await user("other");
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(owner.cookies);
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => /Refused|Content Security/.test(m.text()) && errs.push(m.text()));

  // ---------------- Portfolio
  await p.goto(BASE + "/app/portfolio", { waitUntil: "networkidle" });
  check("portfolio empty state", (await p.textContent("body")).includes("Add your first holding"));
  const add = async (t, sh, c, a) => {
    await p.getByLabel("Ticker").last().fill(t);
    await p.getByLabel("Shares").last().fill(sh);
    await p.getByLabel(/Avg cost/).last().fill(c);
    await p.getByLabel(/Account/).last().fill(a);
    await p.getByRole("button", { name: "Add holding" }).click();
  };
  await add("zztest", "10", "150", "Roth IRA"); // fake tickers: never collide with real quotes
  await p.getByRole("rowheader", { name: /ZZTEST/ }).waitFor({ timeout: 10000 });
  await add("ZZTWO", "5.5", "", "");
  await p.getByRole("rowheader", { name: /ZZTWO/ }).waitFor({ timeout: 10000 });
  const { data: lots } = await admin.from("portfolio_lots").select("ticker, shares, cost_basis, account_label").eq("user_id", owner.id).order("created_at");
  check("two holdings saved, ticker uppercased, optional fields blank", lots.length === 2 && lots[0].ticker === "ZZTEST" && Number(lots[1].shares) === 5.5 && lots[1].cost_basis === null && lots[1].account_label === null, JSON.stringify(lots));

  await add("not a ticker!", "1", "", "");
  await p.locator("[role=alert][class*=error]").waitFor();
  check("bad ticker rejected with guidance", (await p.locator("[role=alert][class*=error]").textContent()).includes("like AAPL"));
  await p.getByLabel("Ticker").last().fill("");

  // Quotes appear once present (simulate the Phase 3 job writing prices).
  await admin.from("quotes").upsert([{ ticker: "ZZTEST", name: "Test Co", last: 200, prev_close: 196, as_of: new Date().toISOString() }]);
  await p.reload({ waitUntil: "networkidle" });
  const body = await p.textContent("body");
  check("value = shares × price once quoted", body.includes("$2,000"));
  check("daily change shown (+$40)", body.includes("+$40.00 today") || body.includes("+$40 today"));

  // Edit, hide, delete.
  await p.getByRole("row", { name: /ZZTWO/ }).getByRole("button", { name: "Edit" }).click();
  await p.getByLabel("Shares").first().fill("6");
  await p.getByRole("button", { name: "Save holding" }).click();
  let vooShares = null;
  for (let t = 0; t < 20 && vooShares !== 6; t++) {
    await p.waitForTimeout(250);
    vooShares = Number((await admin.from("portfolio_lots").select("shares").eq("user_id", owner.id).eq("ticker", "ZZTWO").single()).data.shares);
  }
  check("edit saved", vooShares === 6);
  await p.getByRole("button", { name: "Save holding" }).waitFor({ state: "detached" });
  await p.getByRole("row", { name: /ZZTEST/ }).getByRole("button", { name: "Hide" }).click();
  await p.getByText("hidden from frame").waitFor({ timeout: 10000 });
  check("hide saved", (await admin.from("portfolio_lots").select("hidden").eq("user_id", owner.id).eq("ticker", "ZZTEST").single()).data.hidden === true);
  await p.reload({ waitUntil: "networkidle" });
  check("hidden holding still counts in the total", (await p.textContent("body")).includes("$2,000") && !(await p.textContent("body")).includes("$0.00"));
  const { data: seenLots } = await other.ssr.from("portfolio_lots").select("id");
  check("another account sees none of these holdings", (seenLots ?? []).length === 0);
  p.once("dialog", (d) => d.accept());
  await p.getByRole("row", { name: /ZZTWO/ }).getByRole("button", { name: "Delete" }).click();
  await p.getByRole("rowheader", { name: /ZZTWO/ }).waitFor({ state: "detached", timeout: 10000 });
  check("delete removes the holding", ((await admin.from("portfolio_lots").select("id").eq("user_id", owner.id)).data ?? []).length === 1);
  await p.screenshot({ path: SHOTS + "portfolio.png", fullPage: true });

  // ---------------- News
  await p.goto(BASE + "/app/news", { waitUntil: "networkidle" });
  const { count: realStories } = await admin.from("news_items").select("*", { count: "exact", head: true });
  if (!realStories) check("news empty state", (await p.textContent("body")).includes("No stories yet"));
  const now = Date.now();
  // extract null: frames only show AI-digested stories, so these test stories stay off real frames (QA-76).
  await admin.from("news_items").insert([
    { url: TEST_URLS[0], source: "bbc-world", section: "World", title: `E2E story with a summary ${stamp}`, extract: null, feed_description: "Short extract one.", published_at: new Date(now - 30 * 60000).toISOString() },
    { url: TEST_URLS[1], source: "ars", section: "Science & tech", title: `E2E story without a summary ${stamp}`, extract: null, feed_description: "Short extract two.", published_at: new Date(now - 90 * 60000).toISOString() },
    { url: TEST_URLS[2], source: "techcrunch", section: "Technology", title: `E2E story from a disabled source ${stamp}`, extract: null, feed_description: "Should not appear.", published_at: new Date(now).toISOString() },
  ]);
  await admin.from("ai_cache").insert({ key: `news:${TEST_URLS[0]}`, value: "A longer AI summary of the first story, cached by URL." });
  await admin.from("news_prefs").upsert([{ user_id: owner.id, source: "techcrunch", enabled: false }], { onConflict: "user_id,source" });
  await p.reload({ waitUntil: "networkidle" });
  const nb = await p.textContent("body");
  check("stories listed newest first", nb.indexOf("with a summary") < nb.indexOf("without a summary") && nb.includes("with a summary"));
  check("disabled source filtered out", !nb.includes("from a disabled source"));
  check("sources named in the intro, disabled one left out", nb.includes("BBC World") && !/latest from[^.]*TechCrunch/.test(nb));
  await p.getByRole("button", { name: /with a summary/ }).click();
  await p.getByRole("dialog").waitFor();
  const d1 = await p.getByRole("dialog").textContent();
  check("popup shows the cached AI summary", d1.includes("A longer AI summary"));
  check("popup links to the source (new tab, noopener)", (await p.getByRole("link", { name: /Read the full story/ }).getAttribute("rel")).includes("noopener"));
  await p.screenshot({ path: SHOTS + "news-modal.png" });
  await p.keyboard.press("Escape");
  await p.getByRole("dialog").waitFor({ state: "hidden" });
  await p.getByRole("button", { name: /without a summary/ }).click();
  check("without a summary, popup falls back to the extract", (await p.getByRole("dialog").textContent()).includes("Short extract two."));
  await p.getByRole("button", { name: "Close", exact: true }).click();
  await p.screenshot({ path: SHOTS + "news.png", fullPage: true });

  // Phone.
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  await mctx.addCookies(owner.cookies);
  const mp = await mctx.newPage();
  for (const path of ["/app/portfolio", "/app/news"]) {
    await mp.goto(BASE + path, { waitUntil: "networkidle" });
    await mp.screenshot({ path: SHOTS + `m-${path.split("/").pop()}.png`, fullPage: true });
    check(`mobile ${path}: no horizontal overflow`, (await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth)) === 0);
  }
  await mctx.close();
  check("no page errors / CSP violations", errs.length === 0, errs.join(" | "));
} catch (e) {
  fail++;
  console.log("ERROR", e);
} finally {
  await browser.close();
  await admin.from("news_items").delete().in("url", TEST_URLS);
  await admin.from("ai_cache").delete().in("key", TEST_URLS.map((u) => `news:${u}`));
  await admin.from("quotes").delete().eq("ticker", "ZZTEST"); // only the fake one
  for (const id of users) await admin.auth.admin.deleteUser(id).catch(() => {});
  await admin.from("allowed_emails").delete().in("email", emails);
  console.log(`\n${pass} passed, ${fail} failed · cleaned up test accounts, test stories and the test quote`);
}
process.exitCode = fail ? 1 : 0;
