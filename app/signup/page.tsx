import type { Metadata } from "next";
import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { GoogleButton, OrDivider } from "@/components/GoogleButton";
import { googleReady } from "@/lib/google";

export const metadata: Metadata = { title: "Create your account · GainsTalk" };
export const dynamic = "force-dynamic";

/** Anyone can start their own GainsTalk: Google, or name, email and password. */
export default async function SignupPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error.slice(0, 160) : "";
  const name = typeof sp.name === "string" ? sp.name : "";
  const email = typeof sp.email === "string" ? sp.email : "";
  // The landing page visit this came from (anonymous), so sign-ups can be counted per source.
  const visit = typeof sp.v === "string" && /^[a-z0-9-]{16,40}$/i.test(sp.v) ? sp.v : "";

  return (
    <main className="app plain narrow" style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
      <form method="post" action="/api/signup" className="card stack" style={{ width: "min(400px, calc(100vw - 32px))", gap: 16 }}>
        <LogoMark size={36} variant="light" label="GainsTalk" />
        <div className="stack-sm">
          <h1 className="display" style={{ fontSize: 26, lineHeight: "30px", fontWeight: 800, margin: 0 }}>Create your account</h1>
          <p className="small muted" style={{ margin: 0 }}>Free while we&apos;re in early access. Your clients and messages stay private to you.</p>
        </div>
        {googleReady() && (
          <>
            <GoogleButton label="Sign up with Google" visit={visit} />
            <OrDivider />
          </>
        )}
        <input type="hidden" name="v" value={visit} />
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
        <p className="small muted" style={{ margin: 0, textAlign: "center" }}>
          Already have an account? <Link href="/login" style={{ fontWeight: 700 }}>Log in</Link>
        </p>
        <p className="small muted" style={{ margin: 0, textAlign: "center" }}>
          By signing up you agree to the <Link href="/terms">terms</Link> and <Link href="/privacy">privacy policy</Link>.
        </p>
      </form>
    </main>
  );
}
