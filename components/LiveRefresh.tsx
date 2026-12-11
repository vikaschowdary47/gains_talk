"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Newest = { id: string; clientId: string; name: string; text: string; at?: string } | null;
type Pulse = { v: string; waiting?: number; newest?: Newest };

let waitingNow = 0;
let watchingTitle = false;

function applyTitle() {
  const base = document.title.replace(/^\(\d+\)\s*/, "");
  const want = waitingNow > 0 ? `(${waitingNow}) ${base}` : base;
  if (document.title !== want) document.title = want;
}

/** Tell the sidebar, tab bar and tab title how many clients are waiting. */
export function announceWaiting(count: number) {
  waitingNow = count;
  globalThis.dispatchEvent(new CustomEvent("gt:waiting", { detail: count }));
  applyTitle();
  // Page refreshes put the plain title back; put the count back on it.
  if (!watchingTitle) {
    watchingTitle = true;
    new MutationObserver(applyTitle).observe(document.head, { subtree: true, childList: true, characterData: true });
  }
}

/**
 * Keeps the page up to date: new messages show up within a few seconds, no reload needed.
 * When a new client message arrives it also pops up a "New message from …" card.
 */
export default function LiveRefresh({ every = 5000 }: { every?: number }) {
  const router = useRouter();
  const last = useRef<string | null>(null);
  // Time of the newest client message seen so far; undefined until the first check.
  const seenUpTo = useRef<string | undefined>(undefined);
  const [popup, setPopup] = useState<Newest>(null);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const p = (await fetch("/api/pulse", { cache: "no-store" }).then((r) => r.json())) as Pulse;
        if (stop) return;
        if (last.current !== null && p.v !== last.current) router.refresh();
        last.current = p.v;
        announceWaiting(p.waiting ?? 0);
        // Pop up only for a message that arrived while this page was open, not for an older one
        // that became "newest waiting" because you just answered the one after it.
        const at = p.newest?.at ?? "";
        if (seenUpTo.current !== undefined && at && at > seenUpTo.current) setPopup(p.newest ?? null);
        if (seenUpTo.current === undefined || at > seenUpTo.current) seenUpTo.current = at;
      } catch {
        /* offline for a moment; try again next tick */
      }
    };
    tick();
    const timer = setInterval(tick, every);
    const onShow = () => tick();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      stop = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [every, router]);

  useEffect(() => {
    if (!popup) return;
    const t = setTimeout(() => setPopup(null), 12000);
    return () => clearTimeout(t);
  }, [popup]);

  if (!popup) return null;
  return (
    <div className="new-msg" role="status" aria-live="polite">
      <Link href={`/reply/${popup.id}`} onClick={() => setPopup(null)} className="new-msg-body">
        <span className="new-msg-title">New message from {popup.name}</span>
        <span className="new-msg-text">{popup.text}</span>
      </Link>
      <button type="button" aria-label="Dismiss" onClick={() => setPopup(null)} className="new-msg-x">×</button>
    </div>
  );
}
