import { redirect } from "next/navigation";
import { isTeamAdmin } from "@/lib/store";
import { Sidebar } from "@/components/ui";
import SheetImport from "./SheetImport";

export const dynamic = "force-dynamic";

/** Bring in past check-ins from a Google Forms / Google Sheets / any CSV file. */
export default async function ImportSheetPage() {
  if (!(await isTeamAdmin())) redirect("/today");
  return (
    <main className="app plain has-nav narrow">
      <Sidebar />
      <SheetImport />
    </main>
  );
}
