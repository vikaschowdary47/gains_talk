import { redirect } from "next/navigation";
import { isTeamAdmin, readDB } from "@/lib/store";
import { historyAvailable } from "@/lib/whatsapp";
import ImportWhatsApp from "./ImportWhatsApp";

export const dynamic = "force-dynamic";

export default async function ImportWhatsAppPage() {
  // Setup and adding clients are for the team admin.
  if (!(await isTeamAdmin())) redirect("/today");
  const db = await readDB();
  const wa = db.settings.whatsapp;
  const contacts = db.pending
    .filter((p) => p.handle.channel === "whatsapp")
    .map((p) => ({ id: p.id, name: p.name, number: p.handle.value }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <ImportWhatsApp
      connected={Boolean(wa)}
      businessApp={Boolean(wa?.businessApp)}
      waitingForContacts={Boolean(wa?.contactsSyncAt && !wa.contactsShared && !contacts.length)}
      history={historyAvailable(wa)}
      contacts={contacts}
    />
  );
}
