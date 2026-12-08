import type { Metadata } from "next";
import { LogoMark } from "@/components/Logo";
import { checkinTarget } from "@/lib/accounts";
import { readDB } from "@/lib/store";
import { firstName } from "@/lib/util";
import CheckinForm from "./CheckinForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Weekly check-in", robots: { index: false } };

/** A client's personal check-in page. No app or login: the link is theirs. */
export default async function CheckinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const target = await checkinTarget(token);
  const db = target ? await readDB(target.team) : null;
  const client = db?.contacts.find((c) => c.id === target?.client && c.isClient);
  const lastWeight = [...(client?.stats ?? [])].reverse().find((s) => s.kind === "weight");

  return (
    <main className="app plain narrow" style={{ minHeight: "100dvh", paddingBottom: 40 }}>
      <div className="pad stack" style={{ gap: 16, paddingTop: 24 }}>
        <div className="row" style={{ gap: 10 }}>
          <LogoMark size={28} variant="light" label="GainsTalk" />
          <span className="small muted">Check-in{db?.settings.coachName ? ` for coach ${db.settings.coachName}` : ""}</span>
        </div>
        {!client ? (
          <div className="card" style={{ gap: 8 }}>
            <h1 className="display" style={{ fontSize: 24, margin: 0 }}>This link isn&apos;t active</h1>
            <p className="small muted" style={{ margin: 0 }}>Ask your coach to send you a new check-in link.</p>
          </div>
        ) : (
          <>
            <div className="stack-sm">
              <h1 className="display" style={{ fontSize: 28, lineHeight: "32px", fontWeight: 800, margin: 0 }}>Hey {firstName(client.name)}, how was your week?</h1>
              <p className="small muted" style={{ margin: 0 }}>About 2 minutes. Skip anything you don&apos;t track. Only your coach sees this.</p>
            </div>
            <CheckinForm token={token} unit={lastWeight?.unit === "kg" ? "kg" : "lb"} />
          </>
        )}
      </div>
    </main>
  );
}
