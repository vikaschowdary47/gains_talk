"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Toast, postJSON, useToast } from "@/components/ui";

interface Props {
  name: string;
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
  isOwner: boolean;
  hasPassword: boolean;
  hasGoogle: boolean;
  memberSince: string;
}

const h2 = { fontSize: 17, fontWeight: 800, margin: 0 } as const;

export default function ProfileClient(p: Props) {
  const router = useRouter();
  const [toast, showToast] = useToast();

  // Name
  const [name, setName] = useState(p.name);
  const [savingName, setSavingName] = useState(false);
  const saveName = async () => {
    setSavingName(true);
    const r = await postJSON("/api/profile", { action: "name", name });
    setSavingName(false);
    if (r.error) return showToast(r.error);
    showToast("Name saved");
    router.refresh();
  };

  // Confirm email
  const [verifySent, setVerifySent] = useState(false);
  const resendVerify = async () => {
    const r = await fetch("/api/email/resend-verify", { method: "POST" }).then((x) => x.json()).catch(() => ({}));
    if (r.error) return showToast(r.error);
    setVerifySent(true);
  };

  // Password
  const [pwOpen, setPwOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pwError, setPwError] = useState("");
  const [savingPw, setSavingPw] = useState(false);
  const savePassword = async () => {
    setPwError("");
    if (next.length < 8) return setPwError("Use at least 8 characters.");
    setSavingPw(true);
    const r = await postJSON("/api/profile", { action: "password", current, password: next });
    setSavingPw(false);
    if (r.error) return setPwError(r.error);
    setPwOpen(false);
    setCurrent("");
    setNext("");
    showToast(p.hasPassword ? "Password changed. Other devices are signed out." : "Password added");
    router.refresh();
  };

  // Delete
  const [delOpen, setDelOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [delError, setDelError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const deleteAccount = async () => {
    setDelError("");
    setDeleting(true);
    const r = await postJSON("/api/profile", { action: "delete", confirmEmail });
    setDeleting(false);
    if (r.error) return setDelError(r.error);
    globalThis.location.href = "/coaches";
  };

  return (
    <div className="pad stack">
      <Toast msg={toast} />
      <div className="stack-sm" style={{ padding: "0 4px" }}>
        <h1 className="display" style={{ fontSize: 30, lineHeight: "34px", fontWeight: 800 }}>Profile</h1>
        <p className="small muted" style={{ margin: 0 }}>On GainsTalk since {p.memberSince}.</p>
      </div>

      <section className="card stack" aria-labelledby="details-h">
        <h2 id="details-h" style={h2}>Your details</h2>
        <div className="field">
          <label htmlFor="pf-name">Name</label>
          <input id="pf-name" className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} disabled={p.isOwner} autoComplete="name" />
        </div>
        {name.trim() !== p.name && (
          <button className="btn btn-primary" onClick={saveName} disabled={savingName || !name.trim()}>{savingName ? "Saving…" : "Save name"}</button>
        )}
        <div className="field">
          <span className="label-like" style={{ fontWeight: 700 }}>Email</span>
          <span style={{ fontSize: 16 }}>{p.email || "None"}</span>
          {p.email && !p.emailVerified && (
            <span className="small" style={{ color: "#7A4A00" }}>
              Not confirmed yet.{" "}
              {verifySent ? "Check your inbox for the link." : <button type="button" className="linklike" onClick={resendVerify} style={{ background: "none", border: 0, padding: 0, color: "var(--primary)", fontWeight: 700, cursor: "pointer" }}>Send the link again</button>}
            </span>
          )}
        </div>
      </section>

      {!p.isOwner && (
        <section className="card stack" aria-labelledby="signin-h">
          <h2 id="signin-h" style={h2}>Signing in</h2>
          <ul className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: "22px" }}>
            {p.hasGoogle && <li>With Google ({p.email})</li>}
            <li>{p.hasPassword ? "With your email and password" : "No password yet. Add one to also log in with your email."}</li>
          </ul>
          {pwOpen ? (
            <div className="stack-sm">
              {p.hasPassword && (
                <div className="field">
                  <label htmlFor="pf-cur">Current password</label>
                  <input id="pf-cur" type="password" className="input" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
                </div>
              )}
              <div className="field">
                <label htmlFor="pf-new">{p.hasPassword ? "New password" : "Password"}</label>
                <input id="pf-new" type="password" className="input" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={8} />
                <span className="small muted">At least 8 characters.</span>
              </div>
              {pwError && <p role="alert" className="small" style={{ margin: 0, color: "#A8410F", fontWeight: 600 }}>{pwError}</p>}
              <div className="row" style={{ gap: 8 }}>
                <button className="btn grow" onClick={() => { setPwOpen(false); setPwError(""); }}>Cancel</button>
                <button className="btn btn-primary grow" onClick={savePassword} disabled={savingPw}>{savingPw ? "Saving…" : p.hasPassword ? "Change password" : "Add password"}</button>
              </div>
            </div>
          ) : (
            <button className="btn btn-white" onClick={() => setPwOpen(true)}>{p.hasPassword ? "Change password" : "Add a password"}</button>
          )}
        </section>
      )}

      <section className="card stack-sm" aria-labelledby="work-h">
        <h2 id="work-h" style={h2}>How you work</h2>
        <Link href="/onboarding/voice?from=channels" className="btn btn-white" style={{ justifyContent: "space-between" }}>
          Your reply style <Icon name="chevron-right" size={18} />
        </Link>
        {p.isAdmin && (
          <Link href="/checkin-form" className="btn btn-white" style={{ justifyContent: "space-between" }}>
            Weekly check-in form <Icon name="chevron-right" size={18} />
          </Link>
        )}
        {p.isAdmin && (
          <Link href="/team" className="btn btn-white" style={{ justifyContent: "space-between" }}>
            Your team <Icon name="chevron-right" size={18} />
          </Link>
        )}
        <Link href="/channels" className="btn btn-white" style={{ justifyContent: "space-between" }}>
          Connected apps <Icon name="chevron-right" size={18} />
        </Link>
      </section>

      <form method="post" action="/api/logout">
        <button type="submit" className="btn btn-white" style={{ width: "100%" }}>Log out</button>
      </form>

      {!p.isOwner && (
        <section className="card stack-sm" aria-labelledby="delete-h" style={{ border: "1px solid #F3D3C4" }}>
          <h2 id="delete-h" style={{ ...h2, color: "#A8410F" }}>Delete account</h2>
          <p className="small muted" style={{ margin: 0 }}>
            {p.isAdmin
              ? "Deletes your account and everything in it: clients, messages, notes, photos, voice notes and your Instagram connection. This can't be undone."
              : "Deletes your login. Your clients go back to your team admin, with their messages kept. This can't be undone."}
          </p>
          {delOpen ? (
            <div className="stack-sm">
              <div className="field">
                <label htmlFor="pf-del">Type your email to confirm</label>
                <input id="pf-del" className="input" value={confirmEmail} onChange={(e) => setConfirmEmail(e.target.value)} autoComplete="off" placeholder={p.email} />
              </div>
              {delError && <p role="alert" className="small" style={{ margin: 0, color: "#A8410F", fontWeight: 600 }}>{delError}</p>}
              <div className="row" style={{ gap: 8 }}>
                <button className="btn grow" onClick={() => { setDelOpen(false); setDelError(""); setConfirmEmail(""); }}>Cancel</button>
                <button
                  className="btn grow"
                  style={{ background: "#A8410F", color: "#fff" }}
                  disabled={deleting || confirmEmail.trim().toLowerCase() !== p.email.toLowerCase()}
                  onClick={deleteAccount}
                >
                  {deleting ? "Deleting…" : "Delete forever"}
                </button>
              </div>
            </div>
          ) : (
            <button className="btn" style={{ background: "transparent", color: "#A8410F", border: "1px solid #F3D3C4" }} onClick={() => setDelOpen(true)}>Delete my account</button>
          )}
        </section>
      )}
    </div>
  );
}
