"use client";

import { useState } from "react";

/** "Confirm your email" reminder, with a button to send the link again. */
export default function VerifyEmailBanner({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [msg, setMsg] = useState("");
  const resend = async () => {
    setState("sending");
    const r = await fetch("/api/email/resend-verify", { method: "POST" }).then((x) => x.json()).catch(() => ({}));
    setState(r.ok ? "sent" : "error");
    setMsg(r.error ?? "");
  };
  return (
    <div role="status" style={{ margin: "12px 16px 0", padding: "12px 14px", borderRadius: 16, background: "var(--peri-tint)", color: "var(--peri-ink)", fontSize: 14, lineHeight: "20px", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <span style={{ flex: 1, minWidth: 180 }}>
        {state === "sent" ? `Sent. Check ${email} for the link.` : state === "error" ? msg || "Couldn't send. Try again later." : `Confirm your email (${email}) so you can reset your password if you forget it.`}
      </span>
      {state !== "sent" && (
        <button type="button" className="btn btn-white btn-sm" onClick={resend} disabled={state === "sending"}>
          {state === "sending" ? "Sending…" : "Send link again"}
        </button>
      )}
    </div>
  );
}
