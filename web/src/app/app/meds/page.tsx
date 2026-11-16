import { requirePageUser } from "@/lib/auth";
import { addDays, addedOn, dosesBetween, listMeds, scheduledOn, SLOT_LABELS } from "@/lib/meds";
import { localParts } from "@/lib/routines";
import { ensureSettings } from "@/lib/settings";
import { MedsBoard, type MedView } from "./board";
import ui from "../ui.module.css";

export const metadata = { title: "Medicines · Paperframe" };
export const dynamic = "force-dynamic";

export default async function MedsPage() {
  const { user } = await requirePageUser();
  const settings = await ensureSettings(user.id);
  const today = localParts(settings.timezone).date;
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const meds = await listMeds(user.id);
  const doses = meds.length ? await dosesBetween(user.id, week[0], today) : [];
  const taken = new Set(doses.map((d) => `${d.med_id}/${d.day}/${d.slot}`));
  const views: MedView[] = meds.map((m) => ({
    id: m.id,
    person: m.person,
    name: m.name,
    dose: m.dose,
    note: m.note,
    slots: m.slots,
    days: m.days,
    taken: {
      today: m.slots.filter((s) => taken.has(`${m.id}/${today}/${s}`)),
      yesterday: m.slots.filter((s) => taken.has(`${m.id}/${week[5]}/${s}`)),
    },
    on: { today: scheduledOn(m, today), yesterday: scheduledOn(m, week[5]) && addedOn(m, settings.timezone) <= week[5] },
    week: week.map((day) => {
      if (!scheduledOn(m, day) || addedOn(m, settings.timezone) > day) return "off" as const;
      const n = m.slots.filter((s) => taken.has(`${m.id}/${day}/${s}`)).length;
      return n === m.slots.length ? ("full" as const) : n ? ("part" as const) : day === today ? ("open" as const) : ("none" as const);
    }),
  }));
  const weekLabels = week.map((d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "narrow", timeZone: "UTC" }));
  return (
    <div className={ui.page}>
      <section>
        <h1 className={ui.title}>Medicines</h1>
        <p className={ui.lede}>
          Everyone&rsquo;s medicines and vitamins. The frame shows today&rsquo;s plan each morning; tick doses here. This stays private to your account: it&rsquo;s never sent to AI or shown on family links.
        </p>
      </section>
      <MedsBoard meds={views} slotLabels={SLOT_LABELS} weekLabels={weekLabels} days={{ today, yesterday: week[5] }} />
    </div>
  );
}
