import { redirect } from "next/navigation";
import { isTeamAdmin } from "@/lib/store";
import { readDB } from "@/lib/store";
import { igToken } from "@/lib/instagram";
import ImportInstagram from "./ImportInstagram";

export const dynamic = "force-dynamic";

export default async function ImportInstagramPage({ searchParams }: { searchParams: Promise<{ first?: string }> }) {
  // Setup and adding clients are for the team admin.
  if (!(await isTeamAdmin())) redirect("/today");
  const { first } = await searchParams;
  const db = await readDB();
  return <ImportInstagram connected={Boolean(igToken(db))} first={first === "1"} />;
}
