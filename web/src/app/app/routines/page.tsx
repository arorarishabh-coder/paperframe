import { requirePageUser } from "@/lib/auth";
import { activeRoutine, doneToday, listRoutines, localParts, windowLabel } from "@/lib/routines";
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
