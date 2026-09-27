// Local scheduler for development: calls /api/jobs/tick every 5 minutes (in production, a cron does this).
// Usage: npm run jobs          (JOBS_BASE defaults to http://127.0.0.1:3000)
import fs from "node:fs";

const base = process.env.JOBS_BASE || "http://127.0.0.1:3000";
const secret = fs.readFileSync(".env.local", "utf8").match(/^CRON_SECRET=(.*)$/m)?.[1]?.trim();
if (!secret) throw new Error("CRON_SECRET missing from web/.env.local");

async function run() {
  const t = new Date().toLocaleTimeString();
  try {
    const res = await fetch(`${base}/api/jobs/tick`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
    const body = await res.json();
    const summary = (body.results ?? []).map((r) => `${r.job}:${r.ok ? "ok" : "FAIL"}${r.detail?.errors?.length ? `(${r.detail.errors.length} warn)` : ""}`).join(" ");
    console.log(`[${t}] tick ${res.status} in ${body.ms ?? "?"} ms  ${summary}`);
  } catch (e) {
    console.log(`[${t}] tick failed: ${e.message}`);
  }
}
await run();
setInterval(run, 5 * 60 * 1000);
