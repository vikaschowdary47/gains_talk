"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

interface Props {
  id: string;
  /** Show the coach picker (team admin only). */
  coaches?: { id: string; name: string }[];
  coachId?: string;
  /** Show the country picker (anyone who can edit this client). */
  canEditCountry: boolean;
  country?: string;
  countryGuessed: boolean;
  countries: [string, string][];
  /** Ways to reach them outside any one app. */
  email?: string;
  phone?: string;
  phoneGuessed?: boolean;
}

/** Who handles this client, and where they are. Saves on change. */
export default function ClientSetup(p: Props) {
  const router = useRouter();
  const [error, setError] = useState("");
  const save = async (path: string, body: object) => {
    setError("");
    const r = await fetch(`/api/clients/${p.id}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then((x) => x.json())
      .catch(() => ({}));
    if (!r.ok) setError(r.error ?? "Couldn't save. Try again.");
    router.refresh();
  };
  return (
    <div className="card" style={{ gap: 12, borderRadius: 20 }}>
      {p.coaches && (
        <div className="field">
          <label htmlFor="coach">Coach</label>
          <select id="coach" className="input" defaultValue={p.coachId ?? ""} onChange={(e) => save("coach", { coachId: e.target.value || null })}>
            <option value="">You (not assigned)</option>
            {p.coaches.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      )}
      {p.canEditCountry && (
        <div className="field">
          <label htmlFor="country">Country</label>
          <select id="country" className="input" defaultValue={p.country ?? ""} onChange={(e) => save("country", { country: e.target.value })}>
            <option value="">Not set</option>
            {p.countries.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
          {p.countryGuessed && <span className="small muted">Guessed from their phone number. Change it if it&apos;s wrong.</span>}
        </div>
      )}
      {p.canEditCountry && (
        <>
          <div className="field">
            <label htmlFor="cemail">Email</label>
            <input id="cemail" type="email" className="input" defaultValue={p.email ?? ""} placeholder="Not added yet" autoComplete="off"
              onBlur={(e) => e.target.value.trim() !== (p.email ?? "") && save("contact", { email: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="cphone">Phone</label>
            <input id="cphone" type="tel" className="input" defaultValue={p.phone ?? ""} placeholder="Not added yet" autoComplete="off"
              onBlur={(e) => e.target.value.trim() !== (p.phone ?? "") && save("contact", { phone: e.target.value })} />
            <span className="small muted">
              {p.phoneGuessed ? "From their WhatsApp. " : ""}Keep these so you can always reach them, even if an app changes its rules.
            </span>
          </div>
        </>
      )}
      {error && <p className="small" role="alert" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>{error}</p>}
    </div>
  );
}
