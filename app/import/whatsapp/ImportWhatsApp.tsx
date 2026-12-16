"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Sidebar, Toast, postJSON, useToast } from "@/components/ui";

type Person = { id: string; name: string; number: string };

export default function ImportWhatsApp(p: { connected: boolean; businessApp: boolean; waitingForContacts: boolean; history: boolean; contacts: Person[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const shown = p.contacts.filter((c) => !query.trim() || `${c.name} ${c.number}`.toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const addPicked = async () => {
    setAdding(true);
    const res = await postJSON<{ added: number }>("/api/import/whatsapp", { ids: [...picked] });
    setAdding(false);
    if (res.error) return showToast(res.error);
    showToast(`Added ${res.added} ${res.added === 1 ? "client" : "clients"}`);
    setPicked(new Set());
    router.refresh();
  };
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ added: number; updated: number; skipped: string[] } | null>(null);
  const [toast, showToast] = useToast();
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).length;

  const save = async () => {
    setBusy(true);
    const res = await postJSON<{ added: number; updated: number; skipped: string[] }>("/api/import/manual", { channel: "whatsapp", text });
    setBusy(false);
    if (res.error) return showToast(res.error);
    setDone(res);
    setText("");
    router.refresh();
  };

  return (
    <main className="app plain with-footer has-nav narrow">
      <Sidebar />
      <Toast msg={toast} />
      <div className="pad stack">
        <Link href="/clients" className="back"><Icon name="chevron-left" size={24} stroke={2.2} /> Clients</Link>
        <div className="stack-sm" style={{ padding: "0 4px" }}>
          <h1 className="display" style={{ fontSize: 30, lineHeight: "34px", fontWeight: 800 }}>Add clients from WhatsApp</h1>
          <p className="lead">
            {p.contacts.length
              ? "Tick your clients. Only their messages are read; everyone else is ignored."
              : p.connected && p.businessApp
                ? "Your WhatsApp contacts appear here a few minutes after connecting. You can also paste clients below."
                : "Paste your clients' names and numbers. Their new messages show up from now on."}
          </p>
        </div>

        {p.waitingForContacts && (
          <div className="notice peri" role="status">
            <p style={{ margin: 0 }}>Waiting for WhatsApp to share your contacts. Keep the WhatsApp Business app open on your phone, then refresh this page.</p>
          </div>
        )}

        {p.contacts.length > 0 && (
          <section className="card" style={{ gap: 10 }} aria-labelledby="wa-contacts">
            <h2 id="wa-contacts" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Your WhatsApp contacts ({p.contacts.length})</h2>
            <input className="input" type="search" placeholder="Search by name or number" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search contacts" />
            <ul className="list" style={{ gap: 4, maxHeight: 420, overflowY: "auto" }}>
              {shown.slice(0, 300).map((c) => (
                <li key={c.id}>
                  <label className="row" style={{ gap: 10, padding: "8px 4px", cursor: "pointer" }}>
                    <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} style={{ width: 20, height: 20 }} />
                    <span className="grow" style={{ display: "flex", flexDirection: "column" }}>
                      <span style={{ fontWeight: 600 }}>{c.name}</span>
                      <span className="small muted">{/^\d+$/.test(c.number) ? `+${c.number}` : c.number}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {shown.length > 300 && <p className="small muted" style={{ margin: 0 }}>Showing 300 of {shown.length}. Search to find the rest.</p>}
            <button type="button" className="btn btn-primary" disabled={!picked.size || adding} onClick={addPicked}>
              {adding ? "Adding…" : picked.size ? `Add ${picked.size} as ${picked.size === 1 ? "client" : "clients"}` : "Tick your clients"}
            </button>
            {p.history && <p className="small muted" style={{ margin: 0 }}>Next: on Channels, tap Bring in past chats to add up to 6 months of their messages.</p>}
          </section>
        )}

        {done && (
          <div className="notice mint" role="status">
            <p style={{ margin: 0 }}>
              Added {done.added} {done.added === 1 ? "client" : "clients"}{done.updated ? `, ${done.updated} were already saved` : ""}.
              {done.skipped.length ? ` Skipped ${done.skipped.length} line${done.skipped.length === 1 ? "" : "s"} without a number.` : ""}
            </p>
          </div>
        )}

        <div className="field">
          <label htmlFor="list">{p.contacts.length ? "Or paste clients" : "One client per line"}: name, then phone number</label>
          <textarea id="list" className="textarea" style={{ minHeight: 200 }} placeholder={"Maya Johnson, +1 312 555 0142\nJordan Lee, +44 7700 900123"} value={text} onChange={(e) => setText(e.target.value)} />
          <span className="small muted">Include the country code. You can paste two columns copied from a spreadsheet or your coaching app&apos;s client export.</span>
        </div>

        {!p.connected && (
          <div className="notice peri">
            <p style={{ margin: 0 }}>Tip: connect WhatsApp on the Channels page. If you use the WhatsApp Business app, your contacts and up to 6 months of client chats can come in automatically.</p>
          </div>
        )}
      </div>
      <div className="footer-bar">
        <div>
          <button className="btn btn-primary btn-big" disabled={!lines || busy} onClick={save}>{busy ? "Adding…" : lines ? `Add ${lines} ${lines === 1 ? "client" : "clients"}` : "Paste your clients"}</button>
        </div>
      </div>
    </main>
  );
}
