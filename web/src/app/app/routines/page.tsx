import { requirePageUser } from "@/lib/auth";
import { activeRoutine, doneToday, lastRunDay, listRoutines, localParts, routineResults, windowLabel } from "@/lib/routines";
import { ensureSettings } from "@/lib/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { KidsTabs } from "../kids-tabs";
import { RoutineBoard } from "./board";
import ui from "../ui.module.css";

export const metadata = { title: "Routines · Paperframe" };
export const dynamic = "force-dynamic";

export default async function RoutinesPage() {
  const { user } = await requirePageUser();
  // While the owner is here, the frame checks in every 20 s, so a tick shows quickly.
  await createAdminClient().from("devices").update({ fast_poll_until: new Date(Date.now() + 15 * 60_000).toISOString() }).eq("user_id", user.id);
  const settings = await ensureSettings(user.id);
  const routines = await listRoutines(user.id);
  const today = localParts(settings.timezone).date;
  const live = activeRoutine(routines, settings.timezone)?.id;
  const views = await Promise.all(
    routines.map(async (r) => ({
      id: r.id,
      name: r.name,
      child_name: r.child_name,
      start_time: r.start_time,
      end_time: r.end_time,
      days: r.days,
      steps: r.steps,
      window: windowLabel(r),
      done: await doneToday(r.id, today),
      live: r.id === live,
      child_age: r.child_age,
      results_time: r.results_time ? r.results_time.slice(0, 5) : null,
      ai_messages: r.ai_messages,
      latest: await (async () => {
        if (!r.results_time) return null; // results off: nothing is made or sent anywhere
        const day = lastRunDay(r, settings.timezone);
        const res = day ? await routineResults(r, day).catch(() => null) : null;
        return res && day
          ? { when: day === today ? "Today" : new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }), done: res.done.length, total: r.steps.length, message: res.message, week: res.week }
          : null;
      })(),
    })),
  );
  return (
    <div className={ui.page}>
      <section>
        <h1 className={ui.title}>Kids</h1>
        <p className={ui.lede}>Picture charts for morning and bedtime, and stories to read on the frame.</p>
      </section>
      <KidsTabs active="routines" />
      <RoutineBoard routines={views} />
    </div>
  );
}
