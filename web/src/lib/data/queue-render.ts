import "server-only";
import { after } from "next/server";
import { renderUser } from "./jobs";
import { refreshAllWeather } from "./weather";

/** Redraw this user's frame pages right after the response (the scheduler would, within 5 minutes). */
export function queueRender(userId: string, opts: { weather?: boolean } = {}) {
  after(async () => {
    try {
      if (opts.weather) await refreshAllWeather({ userId }); // e.g. a new city: fetch it before drawing
      await renderUser(userId);
    } catch (e) {
      console.error("render after change failed:", e);
    }
  });
}
