"use client";

import { useState } from "react";

/** Shrink a photo in the browser so it uploads fast and stays small (longest side 1280px, JPEG). */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) return file;
  const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.72));
}

function Scale({ name, label, value, onChange, max = 10, low, high }: { name: string; label: string; value?: number; onChange: (n: number) => void; max?: number; low?: string; high?: string }) {
  return (
    <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>{label}</legend>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${max <= 7 ? max + 1 : 5}, minmax(0, 1fr))`, gap: 6 }}>
        {Array.from({ length: max <= 7 ? max + 1 : max }, (_, i) => (max <= 7 ? i : i + 1)).map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={value === n}
            aria-label={`${label}: ${n}`}
            onClick={() => onChange(n)}
            style={{ height: 44, borderRadius: 12, border: 0, fontSize: 16, fontWeight: 700, cursor: "pointer", background: value === n ? "var(--grad)" : "#fff", color: "var(--ink)", boxShadow: value === n ? "none" : "0 0 0 1px var(--line)" }}
          >
            {n}
          </button>
        ))}
      </div>
      {(low || high) && (
        <div className="row" style={{ justifyContent: "space-between", marginTop: 4 }}>
          <span className="small muted">{low}</span>
          <span className="small muted">{high}</span>
        </div>
      )}
      <input type="hidden" name={name} value={value ?? ""} />
    </fieldset>
  );
}

export default function CheckinForm({ token, unit: startUnit }: { token: string; unit: "lb" | "kg" }) {
  const [unit, setUnit] = useState<"lb" | "kg">(startUnit);
  const [workouts, setWorkouts] = useState<number>();
  const [energy, setEnergy] = useState<number>();
  const [diet, setDiet] = useState<number>();
  const [photos, setPhotos] = useState<File[]>([]);
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setState("sending");
    const fd = new FormData(e.currentTarget);
    fd.delete("photos");
    for (const p of photos) fd.append("photos", await shrink(p), "photo.jpg");
    const res = await fetch(`/api/checkin/${encodeURIComponent(token)}`, { method: "POST", body: fd });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(body.error ?? "Couldn't send. Check your connection and try again.");
      setState("idle");
      return;
    }
    setState("done");
    window.scrollTo({ top: 0 });
  };

  if (state === "done") {
    return (
      <div className="card" style={{ gap: 8, borderRadius: 20 }} role="status">
        <span style={{ fontSize: 20, fontWeight: 800 }}>Sent to your coach</span>
        <span className="small muted">Nice work this week. Your coach will get back to you. You can close this page.</span>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
      <section className="card" style={{ gap: 14, borderRadius: 20 }}>
        <div className="field">
          <label htmlFor="weight" style={{ fontSize: 15 }}>Weight this morning</label>
          <div className="row" style={{ gap: 8 }}>
            <input id="weight" name="weight" inputMode="decimal" className="input" placeholder={unit === "kg" ? "e.g. 82.5" : "e.g. 182.4"} style={{ flex: 1 }} />
            <div role="group" aria-label="Unit" className="row" style={{ gap: 4 }}>
              {(["lb", "kg"] as const).map((u) => (
                <button key={u} type="button" aria-pressed={unit === u} onClick={() => setUnit(u)} style={{ height: 47, width: 52, borderRadius: 12, border: 0, fontWeight: 700, cursor: "pointer", background: unit === u ? "var(--ink)" : "#fff", color: unit === u ? "#fff" : "var(--ink)", boxShadow: unit === u ? "none" : "0 0 0 1px var(--line)" }}>{u}</button>
              ))}
            </div>
          </div>
          <input type="hidden" name="unit" value={unit} />
        </div>
        <Scale name="workouts" label="Workouts this week" value={workouts} onChange={setWorkouts} max={7} />
        <div className="field">
          <label htmlFor="sleep" style={{ fontSize: 15 }}>Average sleep (hours)</label>
          <input id="sleep" name="sleep" inputMode="decimal" className="input" placeholder="e.g. 7" />
        </div>
      </section>

      <section className="card" style={{ gap: 14, borderRadius: 20 }}>
        <Scale name="energy" label="Energy" value={energy} onChange={setEnergy} low="Drained" high="Great" />
        <Scale name="diet" label="How on track was your eating?" value={diet} onChange={setDiet} low="Off track" high="Nailed it" />
      </section>

      <section className="card" style={{ gap: 14, borderRadius: 20 }}>
        <div className="field">
          <label htmlFor="wins" style={{ fontSize: 15 }}>Biggest win this week</label>
          <textarea id="wins" name="wins" className="textarea" rows={2} maxLength={1000} />
        </div>
        <div className="field">
          <label htmlFor="struggles" style={{ fontSize: 15 }}>Anything you need help with?</label>
          <textarea id="struggles" name="struggles" className="textarea" rows={2} maxLength={1000} />
        </div>
        <div className="field">
          <label htmlFor="photos" style={{ fontSize: 15 }}>Progress photos (optional, up to 3)</label>
          <input id="photos" name="photos" type="file" accept="image/*" multiple onChange={(e) => setPhotos(Array.from(e.target.files ?? []).slice(0, 3))} />
          {photos.length > 0 && <span className="small muted">{photos.length} photo{photos.length === 1 ? "" : "s"} ready</span>}
        </div>
      </section>

      {error && <p className="small" role="alert" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>{error}</p>}
      <button type="submit" className="btn btn-primary" disabled={state === "sending"} style={{ height: 54, fontSize: 17 }}>
        {state === "sending" ? "Sending…" : "Send check-in"}
      </button>
    </form>
  );
}
