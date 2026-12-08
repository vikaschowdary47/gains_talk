import { isOwnerData } from "@/lib/instagram";
import LiveRefresh from "@/components/LiveRefresh";
import { readDB } from "@/lib/store";
import { teamMembers } from "@/lib/accounts";
import { clientRows } from "@/lib/queries";
import { COUNTRIES, countryOf, flag } from "@/lib/countries";
import ClientsClient from "./ClientsClient";

export const dynamic = "force-dynamic";

export default async function ClientsPage() {
  const db = await readDB();
  const admin = db.access?.role !== "coach";
  const members = db.teamId ? await teamMembers(db.teamId) : [];
  const coachName = new Map(members.map((m) => [m.id, m.name]));
  const byId = new Map(db.contacts.map((c) => [c.id, c]));

  const rows = clientRows(db).map((r) => {
    const c = byId.get(r.id)!;
    const country = countryOf(c);
    return { ...r, coachId: c.coachId ?? "", coachName: c.coachId ? coachName.get(c.coachId) : undefined, country };
  });
  const countries = [...new Set(rows.map((r) => r.country).filter((x): x is string => !!x))]
    .map((code) => ({ code, label: `${flag(code)} ${COUNTRIES[code] ?? code}` }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const coaches = members.filter((m) => m.teamRole === "coach").map((m) => ({ id: m.id, name: m.name }));

  const hidden = admin
    ? db.contacts
        .filter((c) => !c.isClient)
        .map((c) => ({ id: c.id, name: c.name, initials: c.initials, avatar: c.avatar, channel: c.handles[0]?.channel ?? "texts" }))
    : [];
  return (
    <>
      <LiveRefresh />
      <ClientsClient
        rows={rows}
        hidden={hidden}
        owner={isOwnerData(db) && admin}
        admin={admin}
        me={db.access?.memberId ?? ""}
        coaches={coaches}
        countries={countries}
      />
    </>
  );
}
