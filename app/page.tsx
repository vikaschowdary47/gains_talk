import { redirect } from "next/navigation";
import { readDB } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function Home() {
  const db = await readDB();
  // Team coaches skip setup: the team admin already did it.
  redirect(db.settings.onboarded || db.access?.role === "coach" ? "/today" : "/welcome");
}
