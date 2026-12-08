import { redirect } from "next/navigation";
import { isTeamAdmin } from "@/lib/store";
import ImportWhatsApp from "./ImportWhatsApp";

export const dynamic = "force-dynamic";

export default async function ImportWhatsAppPage() {
  // Setup and adding clients are for the team admin.
  if (!(await isTeamAdmin())) redirect("/today");
  return <ImportWhatsApp />;
}
