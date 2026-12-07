"use client";

import { useState } from "react";
import { Icon } from "@/components/Icon";

/** Copy the client's check-in link with a short message, ready to paste into Instagram or WhatsApp. */
export default function CheckinLink({ id, first, last }: { id: string; first: string; last?: string }) {
  const [state, setState] = useState<"idle" | "busy" | "copied">("idle");
  const [link, setLink] = useState("");
  const copy = async () => {
    setState("busy");
    const r = await fetch(`/api/clients/${id}/checkin-link`, { method: "POST" }).then((x) => x.json()).catch(() => ({}));
    if (!r.message) { setState("idle"); return; }
    setLink(r.url);
    await navigator.clipboard.writeText(r.message).catch(() => {});
    setState("copied");
  };
  return (
    <div className="card" style={{ gap: 10, borderRadius: 20 }}>
      <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontSize: 16, fontWeight: 700 }}>Weekly check-in</span>
        <span className="small muted">{last ? `Last one ${last}` : "None yet"}</span>
      </div>
      <span className="small muted">
        {first} fills in weight, workouts, sleep and photos on a simple page. No app needed. Answers land on their charts.
      </span>
      <button type="button" className="btn btn-white" onClick={copy} disabled={state === "busy"}>
        <Icon name="copy" size={16} stroke={2.2} /> {state === "copied" ? "Copied. Paste it in your chat" : state === "busy" ? "Getting link…" : "Copy check-in message"}
      </button>
      {link && <a href={link} target="_blank" rel="noreferrer" className="small" style={{ wordBreak: "break-all" }}>{link}</a>}
    </div>
  );
}
