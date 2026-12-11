import { notFound } from "next/navigation";
import { isTeamAdmin, readDB } from "@/lib/store";
import { BUILTIN_QUESTIONS, DAYS, MAX_CUSTOM_QUESTIONS, formOf } from "@/lib/checkin";
import { Sidebar } from "@/components/ui";
import CheckinFormSetup from "./CheckinFormSetup";

export const dynamic = "force-dynamic";

/** The coach sets up the weekly check-in their clients fill in on their GainsTalk page. */
export default async function CheckinFormPage() {
  if (!(await isTeamAdmin())) notFound();
  const db = await readDB();
  const clients = db.contacts.filter((c) => c.isClient && !c.demo);
  const sample = clients.find((c) => c.checkinToken);
  return (
    <main className="app plain has-nav narrow">
      <Sidebar />
      <CheckinFormSetup
        initial={formOf(db)}
        builtins={BUILTIN_QUESTIONS}
        days={DAYS}
        maxCustom={MAX_CUSTOM_QUESTIONS}
        withEmail={clients.filter((c) => c.email).length}
        clientCount={clients.length}
        previewUrl={sample ? `/checkin/${sample.checkinToken}` : null}
      />
    </main>
  );
}
