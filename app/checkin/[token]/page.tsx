import type { Metadata } from "next";
import { LogoMark } from "@/components/Logo";
import { checkinTarget } from "@/lib/accounts";
import { readDB } from "@/lib/store";
import { firstName } from "@/lib/util";
import CheckinForm from "./CheckinForm";
import { formOf } from "@/lib/checkin";
import ClientMessages from "./ClientMessages";
import { timeLabel } from "@/lib/util";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your coach", robots: { index: false } };

/**
 * A client's own GainsTalk page: message their coach and send weekly check-ins.
 * No app or login: the link is theirs. It doesn't depend on Instagram or
 * WhatsApp, so coach and client can always reach each other here.
 */
export default async function CheckinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const target = await checkinTarget(token);
  const db = target ? await readDB(target.team) : null;
  const client = db?.contacts.find((c) => c.id === target?.client && c.isClient);
  const lastWeight = [...(client?.stats ?? [])].reverse().find((s) => s.kind === "weight");
  const coach = db?.settings.coachName || "your coach";
  // Only this page's conversation: what the client sent here, and replies sent back here.
  const thread = (db?.messages ?? [])
    .filter((m) => m.clientId === client?.id && m.channel === "portal")
    .sort((a, b) => a.at.localeCompare(b.at))
    .slice(-30)
    .map((m) => ({ id: m.id, mine: m.direction === "in", text: m.direction === "out" ? m.repliedWith ?? m.text : m.text, time: timeLabel(m.at) }));

  return (
    <main className="app plain narrow" style={{ minHeight: "100dvh", paddingBottom: 40 }}>
      <div className="pad stack" style={{ gap: 16, paddingTop: 24 }}>
        <div className="row" style={{ gap: 10 }}>
          <LogoMark size={28} variant="light" label="GainsTalk" />
          <span className="small muted">{coach === "your coach" || /^coach$/i.test(coach) ? "Your coach" : `Coach ${coach}`}</span>
        </div>
        {!client ? (
          <div className="card" style={{ gap: 8 }}>
            <h1 className="display" style={{ fontSize: 24, margin: 0 }}>This link isn&apos;t active</h1>
            <p className="small muted" style={{ margin: 0 }}>Ask your coach to send you a new check-in link.</p>
          </div>
        ) : (
          <>
            <ClientMessages token={token} coach={coach} messages={thread} askEmail={!client.email} />
            <div className="stack-sm" style={{ paddingTop: 8 }}>
              <h1 className="display" style={{ fontSize: 28, lineHeight: "32px", fontWeight: 800, margin: 0 }}>Hey {firstName(client.name)}, how was your week?</h1>
              <p className="small muted" style={{ margin: 0 }}>About 2 minutes. Skip anything you don&apos;t track. Only your coach sees this.</p>
            </div>
            <CheckinForm token={token} unit={lastWeight?.unit === "kg" ? "kg" : "lb"} form={formOf(db!)} />
          </>
        )}
      </div>
    </main>
  );
}
