import type { Metadata } from "next";
import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { emailTokenValid } from "@/lib/accounts";

export const metadata: Metadata = { title: "Choose a new password · GainsTalk" };
export const dynamic = "force-dynamic";

export default async function ResetPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await params;
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error.slice(0, 160) : "";
  const valid = await emailTokenValid(token, "reset_password");
  return (
    <main className="app plain narrow" style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
      <form method="post" action="/api/password/reset" className="card stack" style={{ width: "min(380px, calc(100vw - 32px))", gap: 16 }}>
        <LogoMark size={36} variant="light" label="GainsTalk" />
        <h1 className="display" style={{ fontSize: 26, lineHeight: "30px", fontWeight: 800, margin: 0 }}>Choose a new password</h1>
        {!valid ? (
          <>
            <p className="small" role="alert" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>
              {error || "This link has expired or was already used."}
            </p>
            <Link href="/forgot" className="btn btn-primary">Send a new link</Link>
          </>
        ) : (
          <>
            <input type="hidden" name="token" value={token} />
            <div className="field">
              <label htmlFor="password">New password</label>
              <input id="password" name="password" type="password" className="input" autoComplete="new-password" minLength={8} required autoFocus />
              <span className="small muted">At least 8 characters. You&apos;ll be logged out on your other devices.</span>
            </div>
            {error && <p className="small" role="alert" style={{ margin: 0, color: "var(--coral-ink)", fontWeight: 600 }}>{error}</p>}
            <button type="submit" className="btn btn-primary">Save and log in</button>
          </>
        )}
      </form>
    </main>
  );
}
