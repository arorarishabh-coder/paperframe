"use client";

import { useEffect } from "react";

/** Register the service worker (production only: in dev it would cache hot-reload assets). */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register(`/sw.js?v=${process.env.NEXT_PUBLIC_BUILD_ID ?? "dev"}`).catch(() => {
      // Not fatal: the site works without it; it just can't install or show the offline screen.
    });
  }, []);
  return null;
}
