"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Two taps to take a coach off the team. */
export default function RemoveMember({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    await fetch(`/api/team/members/${id}`, { method: "DELETE" }).catch(() => {});
    setBusy(false);
    router.refresh();
  };
  if (!sure) {
    return <button type="button" className="btn btn-white btn-sm" onClick={() => setSure(true)} aria-label={`Remove ${name}`}>Remove</button>;
  }
  return (
    <button type="button" className="btn btn-sm" style={{ background: "var(--coral-tint)", color: "var(--coral-ink)" }} onClick={remove} disabled={busy}>
      {busy ? "Removing…" : "Remove, clients come back to you"}
    </button>
  );
}
