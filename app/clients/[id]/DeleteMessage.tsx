"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Remove one message from this GainsTalk inbox. It stays in the client's Instagram or WhatsApp. */
export default function DeleteMessage({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    if (!window.confirm("Delete this message from GainsTalk? It stays in the chat on Instagram or WhatsApp.")) return;
    setBusy(true);
    const res = await fetch(`/api/messages/${id}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      window.alert(body.error ?? "Couldn't delete it. Try again.");
      return;
    }
    router.refresh();
  };
  return (
    <button type="button" onClick={remove} disabled={busy} className="small muted" aria-label="Delete this message"
      style={{ background: "none", border: 0, padding: "0 0 0 6px", fontSize: 12, textDecoration: "underline", cursor: "pointer", color: "inherit" }}>
      {busy ? "Deleting…" : "Delete"}
    </button>
  );
}
