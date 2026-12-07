import "server-only";
import { readDB, updateDB } from "./store";
import { FB_BASE, IG_BASE, igToken, isOwnerData } from "./instagram";

type Check = { label: string; ok: boolean; detail: string };

async function call(url: string, token: string, method = "GET", body?: URLSearchParams) {
  try {
    const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}` }, body, cache: "no-store" });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: string; code?: number } };
    return { ok: res.ok && !json.error, json, error: json.error?.message || (res.ok ? "" : `HTTP ${res.status}`) };
  } catch (e) {
    return { ok: false, json: {} as Record<string, unknown>, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Ask Meta whether the Instagram token works and whether the account sends DMs to this app.
 *  With fix=true, subscribe the account to the messages field. */
export async function checkInstagram(fix: boolean): Promise<{ checks: Check[]; canFix: boolean }> {
  const db = await readDB();
  const token = igToken(db);
  const checks: Check[] = [];
  if (!token) return { checks: [{ label: "Access token", ok: false, detail: isOwnerData(db) ? "GainsTalk has no Instagram token. Add INSTAGRAM_TOKEN in Vercel and redeploy." : "Instagram isn't connected yet. Tap Connect Instagram." }], canFix: false };

  // Different Meta token types answer on different servers; try each and keep the one that works.
  const envId = isOwnerData(db) ? process.env.INSTAGRAM_ACCOUNT_ID?.trim() : db.settings.instagram?.userId;
  const tries: { base: string; account: string }[] = [
    { base: IG_BASE(), account: "me" },
    ...(envId ? [{ base: FB_BASE(), account: envId }, { base: IG_BASE(), account: envId }] : []),
  ];
  let base = "", account = "", id = "";
  const errors: string[] = [];
  for (const t of tries) {
    const r = await call(`${t.base}/${t.account}?fields=id,username`, token);
    const r2 = r.ok ? r : await call(`${t.base}/${t.account}?fields=id`, token);
    if (r2.ok) {
      base = t.base; account = t.account; id = String(r2.json.id ?? "");
      const name = r2.json.username ? `@${r2.json.username}` : `account ${id}`;
      checks.push({ label: "Access token", ok: true, detail: `Meta accepted it for ${name} (${new URL(t.base).host}).` });
      break;
    }
    errors.push(`${new URL(t.base).host}/${t.account}: ${r2.error}`);
  }
  if (!base) {
    // Ask Meta what this token can actually see, so the next step is obvious.
    const fb = FB_BASE();
    const who = await call(`${fb}/me?fields=id,name`, token);
    const assigned = await call(`${fb}/me/assigned_instagram_accounts?fields=id,username`, token);
    const pages = await call(`${fb}/me/accounts?fields=name,instagram_business_account{id,username}`, token);
    const appToken = `${process.env.META_APP_ID?.trim()}|${process.env.META_APP_SECRET?.trim()}`;
    const dbg = await call(`${fb}/debug_token?input_token=${encodeURIComponent(token)}`, appToken);
    const d0 = (dbg.json.data ?? {}) as { granular_scopes?: { scope: string; target_ids?: string[] }[] };
    const targetIds = [...new Set((d0.granular_scopes ?? []).flatMap((g) => g.target_ids ?? []))];
    const d = (dbg.json.data ?? {}) as { type?: string; scopes?: string[]; granular_scopes?: { scope: string; target_ids?: string[] }[] };
    const found = [
      ...((assigned.json.data as { id: string; username?: string }[] | undefined) ?? []).map((a) => ({ id: a.id, username: a.username })),
      ...((pages.json.data as { instagram_business_account?: { id: string; username?: string } }[] | undefined) ?? []).flatMap((p) => (p.instagram_business_account ? [p.instagram_business_account] : [])),
    ];
    // The token's own permission targets (e.g. the Instagram account it was made for).
    for (const tid of targetIds) {
      if (found.some((f) => f.id === tid)) continue;
      const t = await call(`${fb}/${tid}?fields=id,username`, token);
      if (t.ok) found.push({ id: tid, username: t.json.username as string | undefined });
    }
    if (found.length) {
      const pick = found[0];
      base = fb; account = pick.id;
      checks.push({ label: "Access token", ok: true, detail: `Found ${pick.username ? `@${pick.username}` : "an Instagram account"} with id ${pick.id}. Using that.` });
    } else {
      checks.push({ label: "Access token", ok: false, detail: `No Meta server accepted it. ${errors.join(" | ")}` });
      checks.push({ label: "What the token sees", ok: false, detail: `me: ${who.ok ? JSON.stringify(who.json) : who.error} | assigned IG: ${assigned.ok ? JSON.stringify(assigned.json.data) : assigned.error} | pages: ${pages.ok ? JSON.stringify(pages.json.data) : pages.error} | app ${(dbg.json.data as { app_id?: string } | undefined)?.app_id ?? "?"}, type ${d.type ?? "?"}, valid ${(dbg.json.data as { is_valid?: boolean } | undefined)?.is_valid}, scopes ${(d.scopes ?? []).join(",") || dbg.error}, targets ${JSON.stringify(d.granular_scopes ?? [])}` });
      return { checks, canFix: false };
    }
  }
  await updateDB((d) => { d.settings.igRoute = { base, account }; });

  if (fix) {
    const r = await call(`${base}/${account}/subscribed_apps`, token, "POST", new URLSearchParams({ subscribed_fields: "messages" }));
    checks.push({ label: "Subscribe to DMs", ok: r.ok, detail: r.ok ? "Done. New DMs should now reach GainsTalk." : `Meta said: ${r.error}` });
  }

  const subs = await call(`${base}/${account}/subscribed_apps`, token);
  if (!subs.ok) {
    checks.push({ label: "DMs to GainsTalk", ok: false, detail: `Couldn't read the subscription: ${subs.error}` });
    return { checks, canFix: true };
  }
  const apps = (subs.json.data as { name?: string; subscribed_fields?: string[] }[] | undefined) ?? [];
  const withMessages = apps.find((a) => (a.subscribed_fields ?? []).includes("messages"));
  checks.push(
    withMessages
      ? { label: "DMs to GainsTalk", ok: true, detail: `Subscribed (${withMessages.name ?? "your app"}: ${(withMessages.subscribed_fields ?? []).join(", ")}).` }
      : { label: "DMs to GainsTalk", ok: false, detail: apps.length ? `The account is linked but not to the messages field (${apps.map((a) => (a.subscribed_fields ?? []).join(", ")).join("; ") || "no fields"}).` : "This account isn't subscribed, so Meta won't send its DMs here." },
  );
  return { checks, canFix: !withMessages };
}
