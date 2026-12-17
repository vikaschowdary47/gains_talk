"use client";

import { useState } from "react";
import { postJSON } from "@/components/ui";
import { firstName } from "@/lib/util";

/** Remove a client and delete everything GainsTalk keeps about them. */
export default function RemoveClient({ id, name }: { id: string; name: string }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const first = firstName(name);

  const remove = async () => {
    setBusy(true);
    const res = await postJSON("/api/settings", { deleteClient: id });
    if (res.error) {
      setBusy(false);
      window.alert(`Couldn't remove ${first}: ${res.error}`);
      return;
    }
    // A full page load: refreshing this page first (the client is gone) could hang the screen.
    window.location.assign("/clients");
  };

  if (!confirming) {
    return (
      <button type="button" className="btn btn-pill sm remove-client" onClick={() => setConfirming(true)}>
        Remove {first} and delete their messages
      </button>
    );
  }
  return (
    <div className="remove-confirm" role="group" aria-label={`Remove ${name}`}>
      <p className="small" style={{ margin: 0 }}>
        This deletes {first}&apos;s messages, drafts and promises from GainsTalk. Their chats in WhatsApp and other apps stay as they are. You can&apos;t undo this.
      </p>
      <span className="row" style={{ gap: 8 }}>
        <button type="button" className="btn btn-pill sm" onClick={() => setConfirming(false)} disabled={busy}>Keep {first}</button>
        <button type="button" className="btn btn-pill sm btn-danger" onClick={remove} disabled={busy}>{busy ? "Deleting…" : "Delete"}</button>
      </span>
    </div>
  );
}
