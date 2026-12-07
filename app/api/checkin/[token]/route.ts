import { after } from "next/server";
import { checkinTarget } from "@/lib/accounts";
import { runAsCoach } from "@/lib/coach-context";
import { parseAnswers, saveCheckin } from "@/lib/checkin";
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
  for (const k of ["weight", "unit", "workouts", "sleep", "energy", "diet", "wins", "struggles"]) raw[k] = form.get(k);
  const answers = parseAnswers(raw);

  const photos: string[] = [];
  for (const f of form.getAll("photos").slice(0, MAX_PHOTOS)) {
    if (!(f instanceof File) || !f.type.startsWith("image/") || f.size === 0 || f.size > MAX_PHOTO_BYTES) continue;
    const name = `${uid("ph_")}.jpg`;
    await saveUpload(name, Buffer.from(await f.arrayBuffer()), target.coach);
    photos.push(name);
  }

  const empty = Object.entries(answers).every(([k, v]) => k === "unit" || v === undefined) && photos.length === 0;
  if (empty) return Response.json({ error: "Fill in at least one answer." }, { status: 400 });

  return runAsCoach(target.coach, async () => {
    const ok = await updateDB((db) => {
      const client = db.contacts.find((c) => c.id === target.client && c.isClient);
      if (!client) return false;
      saveCheckin(db, client, answers, photos);
      return true;
    });
    if (!ok) return Response.json({ error: "Your coach isn't using this link anymore." }, { status: 410 });
    after(() => runAsCoach(target.coach, () => refreshBrief(target.client).catch(() => false)));
    return Response.json({ ok: true });
  });
}
