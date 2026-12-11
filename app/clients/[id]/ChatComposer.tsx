"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { postJSON } from "@/components/ui";

/**
 * The message box under the Chat tab: message a client any time.
 * window: "open" (until closesLabel), "closed" (24 hours passed: copy + open the app), or "none" (no time limit).
 */
export default function ChatComposer({
  clientId,
  first,
  app,
  window: win,
  closesLabel,
  hasPage,
  onPage,
}: {
  clientId: string;
  first: string;
  app: string;
  window: "open" | "closed" | "none";
  closesLabel?: string;
  hasPage: boolean;
  onPage: boolean;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; tone: "ok" | "warn" } | null>(null);

  const send = async (to?: "page") => {
    const draft = text.trim();
    if (!draft || busy) return;
    // Opening a tab and copying only work during the click itself, so do both now if the app will need them.
    const manual = !to && win === "closed";
    const tab = manual ? globalThis.open("", "_blank") : null;
    if (manual) navigator.clipboard?.writeText(draft).catch(() => {});

    setBusy(true);
    setNote(null);
    const res = await postJSON<{ via?: string; openUrl?: string; text?: string }>(`/api/clients/${clientId}/message`, { text: draft, to });
    setBusy(false);
    if (res.error && !res.via) {
      tab?.close();
      return setNote({ text: res.error, tone: "warn" });
    }
    if (res.via === "manual") {
      navigator.clipboard?.writeText(res.text ?? draft).catch(() => {});
      if (res.openUrl) {
        if (tab) tab.location.href = res.openUrl;
        else globalThis.open(res.openUrl, "_blank");
      } else tab?.close();
      setNote({
        text: res.openUrl
          ? app === "Instagram"
            ? `Copied. Their Instagram profile just opened: tap Message, paste, and send. It shows up here once it's sent.`
            : `Copied. Paste it in the ${app} chat that just opened and tap send. It shows up here once it's sent.`
          : res.error ?? `Copied. Send it to ${first} from ${app}.`,
        tone: "warn",
      });
    } else {
      tab?.close();
      setNote({ text: to === "page" || onPage ? `Sent to ${first}'s page.` : `Sent to ${first} on ${app}.`, tone: "ok" });
    }
    setText("");
    router.refresh();
  };

  const hint = onPage
    ? `Goes to ${first}'s GainsTalk page. They get an email if their address is saved.`
    : win === "open"
      ? `Sends as a ${app} message. ${app} lets GainsTalk message ${first} until ${closesLabel}.`
      : win === "closed"
        ? `It's been over 24 hours since ${first} messaged, so ${app} won't let apps send. The button copies your message and opens ${app === "Instagram" ? "their Instagram profile" : `the ${app} chat`}.`
        : `Sends on ${app}.`;

  return (
    <section className="card stack-sm" aria-labelledby="compose-h" style={{ marginTop: 12, borderRadius: 20 }}>
      <h2 id="compose-h" className="sr-only">Message {first}</h2>
      <label htmlFor="compose" className="sr-only">Message to {first}</label>
      <textarea
        id="compose"
        className="input"
        rows={3}
        value={text}
        onChange={(e) => { setText(e.target.value); setNote(null); }}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }}
        placeholder={`Message ${first}`}
        maxLength={2000}
        style={{ resize: "vertical", padding: 12 }}
      />
      <p className="small muted" style={{ margin: "0 4px" }}>{hint}</p>
      {note && (
        <p role="status" className="small" style={{ margin: "0 4px", fontWeight: 600, color: note.tone === "ok" ? "#15603C" : "#7A4A00" }}>{note.text}</p>
      )}
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <button className="btn btn-primary grow" disabled={!text.trim() || busy} onClick={() => send()}>
          <Icon name="chat" size={18} stroke={2.2} />
          {busy ? "Sending…" : win === "closed" && !onPage ? `Copy and open ${app}` : "Send"}
        </button>
        {hasPage && !onPage && (
          <button className="btn btn-white" disabled={!text.trim() || busy} onClick={() => send("page")}>Send to their page</button>
        )}
      </div>
    </section>
  );
}
