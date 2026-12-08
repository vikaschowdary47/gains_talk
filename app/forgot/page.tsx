import type { Metadata } from "next";
import Link from "next/link";
import { LogoMark } from "@/components/Logo";

export const metadata: Metadata = { title: "Reset your password · GainsTalk" };
export const dynamic = "force-dynamic";

export default async function ForgotPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const sent = sp.sent === "1";
  return (
    <main className="app plain narrow" style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
      <form method="post" action="/api/password/forgot" className="card stack" style={{ width: "min(380px, calc(100vw - 32px))", gap: 16 }}>
        <LogoMark size={36} variant="light" label="GainsTalk" />
        <div className="stack-sm">
          <h1 className="display" style={{ fontSize: 26, lineHeight: "30px", fontWeight: 800, margin: 0 }}>Reset your password</h1>
          <p className="small muted" style={{ margin: 0 }}>
            {sent ? "If that email has an account, a reset link is on its way. It works for 30 minutes. Check your spam folder too." : "Enter your email and we'll send you a link to choose a new password."}
          </p>
        </div>
        {!sent && (
          <>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" className="input" autoComplete="email" required autoFocus />
            </div>
            <button type="submit" className="btn btn-primary">Send reset link</button>
          </>
        )}
        <p className="small muted" style={{ margin: 0, textAlign: "center" }}>
          <Link href="/login" style={{ fontWeight: 700 }}>Back to log in</Link>
        </p>
      </form>
    </main>
  );
}
