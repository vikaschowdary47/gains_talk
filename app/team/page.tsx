import Link from "next/link";
import { notFound } from "next/navigation";
import { listAccounts, teamMembers } from "@/lib/accounts";
import { currentMember, readDB } from "@/lib/store";
import { timeLabel } from "@/lib/util";
import { Icon } from "@/components/Icon";
import { Sidebar } from "@/components/ui";
import InviteButton from "./InviteButton";
import TeamSettings from "./TeamSettings";
import RemoveMember from "./RemoveMember";
import CopyFromUpstash from "./CopyFromUpstash";
import { upstashConnected } from "@/lib/migrate/from-upstash";

export const dynamic = "force-dynamic";

/**
 * Team admin: the coaches on the team, adding and removing them, and the team rules.
 * The GainsTalk owner also sees other accounts and the one-time Upstash copy.
 */
export default async function TeamPage() {
  const me = await currentMember();
  if (me?.teamRole !== "admin") notFound();
  const [members, db, accounts] = await Promise.all([
    teamMembers(me.teamId),
    readDB(),
    me.platformOwner ? listAccounts() : Promise.resolve([]),
  ]);
  const coaches = members.filter((m) => m.teamRole === "coach");
  const clientCount = (id: string) => db.contacts.filter((c) => c.isClient && c.coachId === id).length;
  const unassigned = db.contacts.filter((c) => c.isClient && !c.coachId).length;

  return (
    <main className="app plain has-nav narrow">
      <Sidebar />
      <div className="pad stack">
        <Link href="/channels" className="back"><Icon name="chevron-left" size={24} stroke={2.2} /> Channels</Link>
        <div className="stack-sm" style={{ padding: "0 4px" }}>
          <h1 className="display" style={{ fontSize: 30, lineHeight: "34px", fontWeight: 800 }}>Your team</h1>
          <p className="lead">Add coaches and choose who handles each client. Messages still come in and go out through your accounts.</p>
        </div>

        <section className="stack-sm" aria-labelledby="team-h">
          <h2 id="team-h" className="h2" style={{ fontSize: 18, margin: "0 4px" }}>Coaches</h2>
          <ul className="list cards">
            <li className="list-item">
              <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 16, fontWeight: 700 }}>{me.name || db.settings.coachName} (you)</span>
                <span className="small muted">Admin · {unassigned} client{unassigned === 1 ? "" : "s"} not assigned</span>
              </span>
            </li>
            {coaches.map((c) => (
              <li key={c.id} className="list-item">
                <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ fontSize: 16, fontWeight: 700 }}>{c.name}</span>
                  <span className="small muted">{c.email} · {clientCount(c.id)} client{clientCount(c.id) === 1 ? "" : "s"}</span>
                </span>
                <RemoveMember id={c.id} name={c.name} />
              </li>
            ))}
          </ul>
          {coaches.length === 0 && <p className="small muted" style={{ margin: "0 4px" }}>No coaches yet. Send one an invite link.</p>}
        </section>

        <InviteButton kind="team" title="Add a coach" hint="Make a one-time link for them. They pick their own email and password, then see only the clients you give them." />
        <TeamSettings initial={{ signReplies: false, coachesSeeAllClients: false, ...db.settings.team }} />

        {me.platformOwner && (
          <>
            <div className="stack-sm" style={{ padding: "16px 4px 0" }}>
              <h2 className="h2" style={{ fontSize: 18, margin: 0 }}>GainsTalk accounts</h2>
              <p className="small muted" style={{ margin: 0 }}>Only you see this. Each account is its own team with its own clients.</p>
            </div>
            <Link href="/stats" className="btn btn-white" style={{ justifyContent: "space-between" }}>Website stats <Icon name="chevron-right" size={18} /></Link>
            {upstashConnected() && <CopyFromUpstash />}
            <InviteButton kind="account" title="Invite a new account" hint="For a coach or gym starting their own GainsTalk. They can't see your clients." />
            {accounts.length > 0 && (
              <ul className="list cards">
                {accounts.map((a) => (
                  <li key={a.id} className="list-item">
                    <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span style={{ fontSize: 16, fontWeight: 700 }}>{a.name}</span>
                      <span className="small muted">{a.email}</span>
                    </span>
                    <span className="small muted">Joined {timeLabel(a.createdAt).toLowerCase()}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </main>
  );
}
