import Link from "next/link";
import { notFound } from "next/navigation";
import { listAccounts, listInvites } from "@/lib/accounts";
import { ownerSignedIn } from "@/lib/store";
import { timeLabel } from "@/lib/util";
import { Icon } from "@/components/Icon";
import { Sidebar } from "@/components/ui";
import InviteButton from "./InviteButton";
import CopyFromUpstash from "./CopyFromUpstash";
import { upstashConnected } from "@/lib/migrate/from-upstash";

export const dynamic = "force-dynamic";

/** Owner only: coaches with their own GainsTalk account, and invite links. */
export default async function TeamPage() {
  if (!(await ownerSignedIn())) notFound();
  const [coaches, invites] = await Promise.all([listAccounts(), listInvites()]);
  const open = invites.filter((i) => !i.usedBy);
  return (
    <main className="app plain has-nav narrow">
      <Sidebar />
      <div className="pad stack">
        <Link href="/channels" className="back"><Icon name="chevron-left" size={24} stroke={2.2} /> Channels</Link>
        <div className="stack-sm" style={{ padding: "0 4px" }}>
          <h1 className="display" style={{ fontSize: 30, lineHeight: "34px", fontWeight: 800 }}>Coaches</h1>
          <p className="lead">Each coach gets their own private account. They can&apos;t see your clients, and you can&apos;t see theirs.</p>
        </div>
        {upstashConnected() && <CopyFromUpstash />}
        <InviteButton />
        <section className="stack-sm" aria-labelledby="coaches-h">
          <h2 id="coaches-h" className="h2" style={{ fontSize: 18, margin: "0 4px" }}>Accounts</h2>
          {coaches.length === 0 ? (
            <p className="small muted" style={{ margin: "0 4px" }}>No coaches yet. Send someone an invite link.</p>
          ) : (
            <ul className="list cards">
              {coaches.map((c) => (
                <li key={c.id} className="list-item">
                  <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <span style={{ fontSize: 16, fontWeight: 700 }}>{c.name}</span>
                    <span className="small muted">{c.email}</span>
                  </span>
                  <span className="small muted">Joined {timeLabel(c.createdAt).toLowerCase()}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        {open.length > 0 && (
          <p className="small muted" style={{ margin: "0 4px" }}>{open.length} unused invite link{open.length === 1 ? "" : "s"}. Each link works once.</p>
        )}
      </div>
    </main>
  );
}
