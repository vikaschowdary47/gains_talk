import { after } from "next/server";
import { checkinTarget } from "@/lib/accounts";
import { runAsTeam } from "@/lib/team-context";
import { formOf, parseAnswers, saveCheckin } from "@/lib/checkin";
import { readDB } from "@/lib/store";
import { saveUpload, updateDB } from "@/lib/store";
import { refreshBrief } from "@/lib/brief";
import { uid } from "@/lib/util";

export const dynamic = "force-dynamic";

const MAX_PHOTOS = 3;
const MAX_PHOTO_BYTES = 650 * 1024; // the page shrinks photos before sending

/** A client submits their check-in. Public: the link itself is the key. */
export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const target = await checkinTarget(token);
  if (!target) return Response.json({ error: "This check-in link isn't valid anymore. Ask your coach for a new one." }, { status: 404 });

  const form = await req.formData().catch(() => null);
  if (!form) return Response.json({ error: "Couldn't read the form. Try again." }, { status: 400 });
  const raw: Record<string, unknown> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string" && k.length <= 40) raw[k] = v;
  // The coach's form decides which questions count (built-ins switched off are ignored).
  const settings = await runAsTeam(target.team, () => readDB());
  const setup = formOf(settings);
  const answers = parseAnswers(raw, setup);

  const photos: string[] = [];
  for (const f of setup.off.includes("photos") ? [] : form.getAll("photos").slice(0, MAX_PHOTOS)) {
    if (!(f instanceof File) || !f.type.startsWith("image/") || f.size === 0 || f.size > MAX_PHOTO_BYTES) continue;
    const name = `${uid("ph_")}.jpg`;
    await saveUpload(name, Buffer.from(await f.arrayBuffer()), target.team);
    photos.push(name);
  }

  const empty = Object.entries(answers).every(([k, v]) => k === "unit" || v === undefined || (Array.isArray(v) && v.length === 0)) && photos.length === 0;
  if (empty) return Response.json({ error: "Fill in at least one answer." }, { status: 400 });

  return runAsTeam(target.team, async () => {
    const ok = await updateDB((db) => {
      const client = db.contacts.find((c) => c.id === target.client && c.isClient);
      if (!client) return false;
      saveCheckin(db, client, answers, photos);
      return true;
    });
    if (!ok) return Response.json({ error: "Your coach isn't using this link anymore." }, { status: 410 });
    after(() => runAsTeam(target.team, () => refreshBrief(target.client).catch(() => false)));
    return Response.json({ ok: true });
  });
}
