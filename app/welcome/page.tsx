import { redirect } from "next/navigation";
import { isTeamAdmin } from "@/lib/store";
import { readDB } from "@/lib/store";
import WelcomeClient from "./WelcomeClient";

export const dynamic = "force-dynamic";

export default async function WelcomePage() {
  // Setup and adding clients are for the team admin.
  if (!(await isTeamAdmin())) redirect("/today");
  const db = await readDB();
  return <WelcomeClient initialApps={db.settings.apps} />;
}
