import type { Metadata } from "next";
import { LogoMark } from "@/components/Logo";
import { inviteDetails } from "@/lib/accounts";
import { GoogleButton, OrDivider } from "@/components/GoogleButton";
import { googleReady } from "@/lib/google";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Join GainsTalk", robots: { index: false } };

/** Where an invited coach creates their account. */
export default async function JoinPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { code } = await params;
  const sp = await searchParams;
  const invite = await inviteDetails(code);
  const open = invite.open;
  const error = typeof sp.error === "string" ? sp.error : "";
  const name = typeof sp.name === "string" ? sp.name : "";
  const email = typeof sp.email === "string" ? sp.email : "";

  return (
    <main className="app plain narrow" style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
      <form method="post" action="/api/join" className="card stack" style={{ width: "min(400px, calc(100vw - 32px))", gap: 16 }}>
        <LogoMark size={36} variant="light" label="GainsTalk" />
        <div className="stack-sm">
          <h1 className="display" style={{ fontSize: 26, lineHeight: "30px", fontWeight: 800, margin: 0 }}>{invite.teamName ? `Join ${invite.teamName}` : "Create your account"}</h1>
          <p className="small muted" style={{ margin: 0 }}>
            {invite.teamName
              ? "You'll reply to the clients they assign to you, from their account."
              : "Your clients and messages stay in your own private space. No one else can see them."}
          </p>
        </div>
        {!open ? (
          <p className="small" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>
            This invite link has already been used or doesn&apos;t exist. Ask for a new one, or <a href="/login">log in</a>.
          </p>
        ) : (
          <>
            {googleReady() && (
              <>
                <GoogleButton invite={code} />
                <OrDivider />
              </>
            )}
            <input type="hidden" name="code" value={code} />
            <div className="field">
              <label htmlFor="name">Your name</label>
              <input id="name" name="name" className="input" autoComplete="name" defaultValue={name} required autoFocus />
            </div>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" className="input" autoComplete="email" defaultValue={email} required />
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <input id="password" name="password" type="password" className="input" autoComplete="new-password" minLength={8} required />
              <span className="small muted">At least 8 characters.</span>
            </div>
            {error && <p className="small" role="alert" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>{error}</p>}
            <button type="submit" className="btn btn-primary">Create account</button>
            <p className="small muted center" style={{ margin: 0 }}>Already have an account? <a href="/login">Log in</a></p>
          </>
        )}
      </form>
    </main>
  );
}
