import LiveRefresh from "@/components/LiveRefresh";
import TimeZoneSync from "@/components/TimeZoneSync";
import { redirect } from "next/navigation";
import { currentMember, myWork, readDB } from "@/lib/store";
import VerifyEmailBanner from "@/components/VerifyEmailBanner";
import { lastInbound, needsReply, quietClients } from "@/lib/queries";
import { timeLabel, todayLabel } from "@/lib/util";
import TodayClient from "./TodayClient";

export const dynamic = "force-dynamic";

export default async function TodayPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const db = myWork(await readDB());
  if (!db.settings.onboarded) redirect("/welcome");
  const byId = new Map(db.contacts.map((c) => [c.id, c]));

  const queue = needsReply(db).map((m) => {
    const c = byId.get(m.clientId)!;
    return {
      id: m.id,
      text: m.text,
      time: timeLabel(m.at),
      channel: m.channel,
      client: { id: c.id, name: c.name, initials: c.initials, avatar: c.avatar },
      context: c.goals[0] ? `Goal: ${c.goals[0].title}${c.goals[0].target ? `, ${c.goals[0].target}` : ""}` : null,
    };
  });

  const quiet = quietClients(db).map(({ contact, days }) => ({
    id: contact.id,
    name: contact.name,
    initials: contact.initials,
    avatar: contact.avatar,
    days,
    lastMessageId: lastInbound(db, contact.id)?.id ?? null,
  }));

  const promises = db.promises
    .filter((p) => !p.done)
    .map((p) => ({ id: p.id, text: p.text, due: p.due ?? null, clientId: p.clientId }));

  // "Mon 6:00 PM" style labels, sorted by how soon that weekday comes up.
  const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const todayIdx = new Date().getDay();
  const soon = (when: string) => {
    const d = DAYS.indexOf(when.slice(0, 3).toLowerCase());
    return d < 0 ? 99 : (d - todayIdx + 7) % 7;
  };
  const sessions = db.contacts
    .filter((c) => c.isClient && c.nextSession)
    .map((c) => ({ id: c.id, name: c.name, when: c.nextSession!.when, topic: c.nextSession!.topic }))
    .sort((a, b) => soon(a.when) - soon(b.when));

  const pending = db.pending.filter((p) => !p.fromContacts).map((p) => ({ id: p.id, name: p.name, channel: p.handle.channel, handle: p.handle.value, seen: timeLabel(p.firstSeen) }));

  const today = todayLabel();

  // One notice at the top: the result of an email link, or a reminder to confirm the email.
  const me = await currentMember();
  const note = (text: string, tone: "good" | "bad") => (
    <p role="status" style={{ margin: "12px 16px 0", padding: "12px 14px", borderRadius: 16, fontSize: 14, fontWeight: 600, background: tone === "good" ? "var(--mint-tint)" : "var(--coral-tint)", color: tone === "good" ? "var(--mint-ink)" : "var(--coral-ink)" }}>{text}</p>
  );
  const topNotice =
    sp.email === "verified" ? note("Email confirmed. Thanks!", "good")
    : sp.email === "link-expired" ? note("That link has expired. Send a new one below.", "bad")
    : sp.password === "changed" ? note("Password changed. You've been logged out on your other devices.", "good")
    : null;
  const banner = me && !me.emailVerified && me.email ? <VerifyEmailBanner email={me.email} /> : null;

  return (
    <>
    <TimeZoneSync saved={db.settings.timeZone} />
    <LiveRefresh />
    <TodayClient
      coachName={db.settings.coachName}
      today={today}
      queue={queue}
      quiet={quiet}
      promises={promises}
      sessions={sessions}
      pending={pending}
      clients={db.contacts.filter((c) => c.isClient).map((c) => ({ id: c.id, name: c.name })).sort((a, b) => a.name.localeCompare(b.name))}
      defaultAngle={db.settings.style.defaultAngle}
      topNotice={<>{topNotice}{banner}</>}
      aiNotice={!process.env.ANTHROPIC_API_KEY ? "AI drafting is off, so replies use simple templates for now." : db.settings.aiStatus && !db.settings.aiStatus.ok ? db.settings.aiStatus.detail : undefined}
    />
    </>
  );
}
