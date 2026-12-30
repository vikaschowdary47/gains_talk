import TimeZoneSync from "@/components/TimeZoneSync";
import { readDB } from "@/lib/store";
import { fileStorageReady } from "@/lib/db/files";
import { isOwnerData } from "@/lib/instagram";
import { timeLabel } from "@/lib/util";
import { aiEnabled } from "@/lib/ai";
import { instagramApiReady, messengerApiReady, whatsappApiReady } from "@/lib/send";
import { instagramLoginReady, instagramMissing } from "@/lib/instagram";
import { graphVersion } from "@/lib/meta";
import { historyAvailable, whatsappMissing, whatsappSignupReady } from "@/lib/whatsapp";
import ChannelsClient, { type ChannelRow } from "./ChannelsClient";
import { Sidebar } from "@/components/ui";

/** Team coaches don't manage channels: the team admin connects them once for everyone. */
function CoachAccount({ name }: { name: string }) {
  return (
    <main className="app plain has-nav narrow">
      <Sidebar />
      <div className="pad stack">
        <h1 className="display" style={{ fontSize: 30, lineHeight: "34px", fontWeight: 800, padding: "0 4px" }}>Account</h1>
        <section className="card" style={{ gap: 8 }}>
          <span style={{ fontSize: 16, fontWeight: 700 }}>{name}</span>
          <span className="small muted">You&apos;re a coach on this team. Messages come in and go out through the team&apos;s Instagram and WhatsApp, which your team admin connects.</span>
        </section>
        <form method="post" action="/api/logout">
          <button type="submit" className="btn btn-white" style={{ width: "100%" }}>Log out</button>
        </form>
      </div>
    </main>
  );
}

export const dynamic = "force-dynamic";

export default async function ChannelsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const db = await readDB();
  if (db.access?.role === "coach") return <CoachAccount name={db.access.name} />;
  const ig = db.settings.instagram;
  const wa = db.settings.whatsapp;
  const waSignup = !wa && whatsappSignupReady()
    ? { appId: process.env.META_APP_ID!, configId: process.env.WHATSAPP_CONFIG_ID!, graphVersion: graphVersion(), esVersion: process.env.WHATSAPP_SIGNUP_VERSION || "v4" }
    : undefined;
  const igNotice =
    sp.ig === "connected" ? `Instagram connected${ig?.username ? ` as @${ig.username}` : ""}.`
    : sp.ig === "error" ? `Instagram didn't connect. ${typeof sp.reason === "string" ? sp.reason : ""}`.trim()
    : sp.ig === "setup" ? `Add ${instagramMissing().join(", ")} in Vercel first, then redeploy.`
    : undefined;
  const clientCount = db.contacts.filter((c) => c.isClient).length;
  const domain = process.env.INBOUND_EMAIL_DOMAIN || "in.gainstalk.com";

  const igVerify = process.env.INSTAGRAM_VERIFY_TOKEN || process.env.META_VERIFY_TOKEN;
  const msVerify = process.env.MESSENGER_VERIFY_TOKEN || process.env.META_VERIFY_TOKEN;
  const intake = Boolean(process.env.INTAKE_TOKEN);
  const rows: ChannelRow[] = [
    {
      channel: "instagram",
      name: "Instagram",
      state: ig ? "on" : instagramApiReady(db) && igVerify ? "on" : "setup",
      note: ig
        ? `Connected as ${ig.username ? `@${ig.username}` : "your professional account"}. DMs arrive here and replies send straight from here.`
        : instagramApiReady(db)
          ? "Connected with a token from your Meta app. DMs arrive here and replies send straight from here."
        : instagramLoginReady()
          ? "Connect your Instagram professional account (Business or Creator). DMs then arrive here, and replies send from here."
          : "Not connected yet.",
      tech: !ig && !instagramApiReady(db) && !instagramLoginReady() ? `GainsTalk can't see ${instagramMissing().join(", ")} in Vercel yet. Add ${instagramMissing().length > 1 ? "them" : "it"} for Production and redeploy.` : undefined,
      connect: !ig && !instagramApiReady(db) && instagramLoginReady() ? { href: "/api/instagram/connect", label: "Connect Instagram" } : undefined,
      disconnect: ig ? "instagram" : undefined,
    },
    {
      channel: "whatsapp",
      name: "WhatsApp Business",
      state: wa || whatsappApiReady(db) ? "on" : "setup",
      note: wa
        ? `Connected: ${wa.number ?? "your number"}${wa.name ? ` (${wa.name})` : ""}. ${wa.businessApp ? "Still works in the WhatsApp Business app on your phone; replies from either place show up here." : "Client messages arrive here and replies send from here."}${
            !wa.historySyncAt ? "" : wa.historyImported ? ` Past chats: ${wa.historyImported.toLocaleString("en-US")} messages brought in.` : " Past chats: asked for, nothing brought in yet. Keep the WhatsApp Business app open on your phone."
          }`
        : whatsappApiReady(db)
          ? "Connected with the number from your Meta app. Replies send straight from here."
          : whatsappSignupReady()
            ? "Connect the number clients message you on. A number on the WhatsApp Business app keeps working on your phone (you scan a QR code). A new number gets a code by text or call."
            : "Not connected yet. Until then, replies open WhatsApp ready to send.",
      tech: wa
        ? "Meta charges for replies after the first 1,000 a month on this number (under a US cent each), billed to the payment method on your WhatsApp account. Add one in WhatsApp Manager if you haven't."
        : !whatsappApiReady(db) && !whatsappSignupReady() ? `GainsTalk can't see ${whatsappMissing().join(", ")} in Vercel yet. Add ${whatsappMissing().length > 1 ? "them" : "it"} for Production and redeploy.` : undefined,
      disconnect: wa ? "whatsapp" : undefined,
      history: historyAvailable(wa) ? { clients: db.contacts.filter((c) => c.isClient && c.handles.some((h) => h.channel === "whatsapp")).length } : undefined,
    },
    {
      channel: "messenger",
      name: "Facebook Messenger",
      state: messengerApiReady(db) && msVerify ? "on" : msVerify ? "partial" : "setup",
      note: messengerApiReady(db) && msVerify
        ? "Connected. Messages to your Facebook Page arrive here and replies send straight from here."
        : msVerify
          ? "Receiving messages. Replies can't send from here yet."
          : "Messages to your Facebook business Page. Connect the Page in your Meta app.",
    },
    { channel: "tiktok", name: "TikTok", state: "manual", note: "TikTok doesn't let apps read DMs in most regions yet. Share a screenshot and it goes to the right client." },
    {
      channel: "trainerize",
      name: "Trainerize",
      state: intake ? "partial" : "setup",
      note: intake
        ? "Send new Trainerize messages from Zapier to your intake link. Full sync needs their Studio plan."
        : "Can connect through Zapier. Full sync needs their Studio plan.",
    },
    {
      channel: "texts",
      name: "Texts and iMessage",
      state: "manual",
      note: intake
        ? "Apps can't read your texts. Share a message or screenshot, or use the iPhone Shortcut with your intake link."
        : "Apps can't read your texts. Share a message or screenshot to GainsTalk and it goes to the right client.",
    },
  ];

  // What Meta last sent us, per channel, so setup problems are visible.
  for (const r of rows) {
    if (r.channel !== "whatsapp" && r.channel !== "instagram" && r.channel !== "messenger") continue;
    const last = (db.webhookLog ?? []).find((e) => e.channel === r.channel);
    if (last) r.lastHook = { ...last, when: timeLabel(last.at) };
    else if (r.state !== "setup") r.lastHook = null;
  }

  return (
    <>
    <TimeZoneSync saved={db.settings.timeZone} />
    <ChannelsClient
      rows={rows}
      clientCount={clientCount}
      ignoredCount={db.settings.ignoredCount}
      forwarding={`${db.settings.forwardingLocalPart}@${domain}`}
      emailReady={Boolean(process.env.INBOUND_EMAIL_TOKEN)}
      ai={aiEnabled()}
      filesReady={fileStorageReady() || !process.env.VERCEL}
      notice={igNotice}
      owner={isOwnerData(db)}
      waSignup={waSignup}
    />
    </>
  );
}
