import { redirect } from "next/navigation";
import { isTeamAdmin } from "@/lib/store";
import { readDB } from "@/lib/store";
import VoiceClient from "./VoiceClient";

export const dynamic = "force-dynamic";

export default async function VoicePage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  // Setup and adding clients are for the team admin.
  if (!(await isTeamAdmin())) redirect("/today");
  const { from } = await searchParams;
  const db = await readDB();
  const sent = db.messages.filter((m) => m.direction === "out").map((m) => m.text);
  return <VoiceClient style={db.settings.style} sentCount={sent.length} settingsMode={Boolean(from)} />;
}
