"use client";

import { useEffect } from "react";

/*
 * Counts how this visit goes: where it came from, which sections were seen,
 * how far down the page, which buttons were pressed. Sends small anonymous
 * beacons to our own /api/track. No cookies, nothing personal.
 *
 * Sections are marked with data-section, buttons with data-track. Links with
 * data-visit get ?v=<visit id> so a sign-up can be matched to its source.
 */
export default function VisitTracker() {
  useEffect(() => {
    let id = "";
    try {
      id = sessionStorage.getItem("gt_visit") ?? "";
      if (!id) {
        id = crypto.randomUUID();
        sessionStorage.setItem("gt_visit", id);
      }
    } catch {
      id = crypto.randomUUID();
    }

    const started = Date.now();
    const params = new URLSearchParams(location.search);
    let referrer = "";
    try {
      referrer = document.referrer ? new URL(document.referrer).hostname : "";
    } catch {}
    const base = {
      id,
      utmSource: params.get("utm_source") ?? "",
      utmMedium: params.get("utm_medium") ?? "",
      utmCampaign: params.get("utm_campaign") ?? "",
      referrer,
      device: matchMedia("(max-width: 760px)").matches ? "mobile" : "desktop",
    };
    let maxScroll = 0;

    const send = (extra: Record<string, unknown> = {}, beacon = false) => {
      const body = JSON.stringify({ ...base, scroll: maxScroll, seconds: Math.round((Date.now() - started) / 1000), ...extra });
      if (beacon && navigator.sendBeacon) navigator.sendBeacon("/api/track", new Blob([body], { type: "text/plain" }));
      else fetch("/api/track", { method: "POST", body, keepalive: true }).catch(() => {});
    };
    send({ section: "hero" });

    // Sign-up links carry this visit's id, so the account can be matched to where it came from.
    document.querySelectorAll<HTMLAnchorElement>("a[data-visit]").forEach((a) => {
      const u = new URL(a.href, location.href);
      u.searchParams.set("v", id);
      a.href = u.pathname + u.search;
    });

    const seen = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const name = (e.target as HTMLElement).dataset.section;
          if (e.isIntersecting && name && !seen.has(name)) {
            seen.add(name);
            send({ section: name });
          }
        }
      },
      { threshold: 0.35 },
    );
    document.querySelectorAll<HTMLElement>("[data-section]").forEach((el) => observer.observe(el));

    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const h = document.documentElement;
        const pct = Math.round(((h.scrollTop + innerHeight) / h.scrollHeight) * 100);
        maxScroll = Math.max(maxScroll, Math.min(100, pct));
        ticking = false;
      });
    };
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>("[data-track]");
      if (el) send({ click: el.dataset.track }, true);
    };
    const onDemo = () => send({ demo: true });
    const onHide = () => {
      if (document.visibilityState === "hidden") send({}, true);
    };

    addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("click", onClick);
    window.addEventListener("gt:demo", onDemo, { once: true });
    document.addEventListener("visibilitychange", onHide);
    return () => {
      observer.disconnect();
      removeEventListener("scroll", onScroll);
      document.removeEventListener("click", onClick);
      window.removeEventListener("gt:demo", onDemo);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);
  return null;
}
