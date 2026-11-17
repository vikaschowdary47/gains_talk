import type { Metadata } from "next";
import { LogoMark } from "@/components/Logo";
import { loginConfigured, safeNext } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Log in · GainsTalk", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  const wrong = sp.error === "1";
  const ready = loginConfigured();

  return (
    <main className="app plain narrow" style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
      <form method="post" action="/api/login" className="card stack" style={{ width: "min(380px, calc(100vw - 32px))", gap: 16 }}>
        <LogoMark size={36} label="GainsTalk" />
        <div className="stack-sm">
          <h1 className="display" style={{ fontSize: 26, lineHeight: "30px", fontWeight: 800, margin: 0 }}>Log in</h1>
          <p className="small muted" style={{ margin: 0 }}>Your clients&apos; messages are behind this login.</p>
        </div>
        {!ready ? (
          <p className="small" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>
            Login isn&apos;t set up yet. Add APP_PASSWORD in Vercel, then redeploy.
          </p>
        ) : (
          <>
            <input type="hidden" name="next" value={next} />
            <div className="field">
              <label htmlFor="password">Password</label>
              <input id="password" name="password" type="password" className="input" autoComplete="current-password" autoFocus required />
            </div>
            {wrong && <p className="small" role="alert" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>That password didn&apos;t match. Try again.</p>}
            <button type="submit" className="btn btn-primary">Log in</button>
          </>
        )}
      </form>
    </main>
  );
}
