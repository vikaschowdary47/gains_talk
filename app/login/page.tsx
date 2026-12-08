import type { Metadata } from "next";
import { LogoMark } from "@/components/Logo";
import { GoogleButton, OrDivider } from "@/components/GoogleButton";
import { googleReady } from "@/lib/google";
import Link from "next/link";
import { loginConfigured, safeNext } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Log in · GainsTalk", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  const wrong = sp.error === "1";
  const locked = sp.error === "locked";
  const gone = sp.error === "gone";
  const googleSetup = sp.error === "google-setup";
  const signedOut = sp.error === "signed-out";
  // Messages passed back from Google sign-in are shown as they are.
  const other = typeof sp.error === "string" && !["1", "locked", "gone", "google-setup", "signed-out"].includes(sp.error) ? sp.error.slice(0, 160) : "";
  const google = googleReady();
  const email = typeof sp.email === "string" ? sp.email : "";
  const ready = loginConfigured();

  return (
    <main className="app plain narrow" style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
      <form method="post" action="/api/login" className="card stack" style={{ width: "min(380px, calc(100vw - 32px))", gap: 16 }}>
        <LogoMark size={36} variant="light" label="GainsTalk" />
        <div className="stack-sm">
          <h1 className="display" style={{ fontSize: 26, lineHeight: "30px", fontWeight: 800, margin: 0 }}>Log in</h1>
          <p className="small muted" style={{ margin: 0 }}>Your clients&apos; messages stay private to your account.</p>
        </div>
        {!ready ? (
          <p className="small" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>
            Login isn&apos;t set up yet. Add APP_PASSWORD in Vercel, then redeploy.
          </p>
        ) : (
          <>
            {google && (
              <>
                <GoogleButton next={next} />
                <OrDivider />
              </>
            )}
            <input type="hidden" name="next" value={next} />
            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" className="input" autoComplete="username" defaultValue={email} autoFocus />
            </div>
            <div className="field">
              <span className="row" style={{ justifyContent: "space-between" }}>
                <label htmlFor="password">Password</label>
                <Link href="/forgot" className="small" style={{ fontWeight: 600 }}>Forgot password?</Link>
              </span>
              <input id="password" name="password" type="password" className="input" autoComplete="current-password" required />
            </div>
            {wrong && <p className="small" role="alert" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>That email and password didn&apos;t match. Try again.</p>}
            {gone && <p className="small" role="alert" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>Your access to this team was removed. Ask your team admin if that&apos;s a mistake.</p>}
            {locked && <p className="small" role="alert" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>Too many tries. Wait 15 minutes, then log in again.</p>}
            {googleSetup && <p className="small" role="alert" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>Google sign-in isn&apos;t set up yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel.</p>}
            {signedOut && <p className="small" role="alert" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>Your password was changed, so you were logged out. Log in with the new one.</p>}
            {other && <p className="small" role="alert" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>{other}</p>}
            <button type="submit" className="btn btn-primary">Log in</button>
            <p className="small muted" style={{ margin: 0, textAlign: "center" }}>
              New here? <Link href="/signup" style={{ fontWeight: 700 }}>Create an account</Link>
            </p>
          </>
        )}
      </form>
    </main>
  );
}
