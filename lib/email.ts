import "server-only";

/**
 * Sending email through Resend (resend.com).
 *   RESEND_API_KEY  from Resend -> API Keys (server-only, lives in Vercel)
 *   EMAIL_FROM      a sender on your verified domain, e.g. "GainsTalk <hello@gainstalk.com>"
 * Without a key, emails are printed to the server log instead (local development only).
 */

export function emailReady(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

export interface Email {
  to: string;
  subject: string;
  /** Plain text; the HTML version is built from it. */
  text: string;
  /** A button under the text. */
  button?: { label: string; url: string };
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function html(e: Email): string {
  const paragraphs = e.text.split(/\n{2,}/).map((p) => `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:#16183A">${escape(p).replace(/\n/g, "<br>")}</p>`).join("");
  const button = e.button
    ? `<p style="margin:24px 0"><a href="${escape(e.button.url)}" style="display:inline-block;padding:14px 22px;border-radius:14px;background:#14A8E6;color:#16183A;font-weight:700;font-size:16px;text-decoration:none">${escape(e.button.label)}</a></p>
       <p style="margin:0 0 16px;font-size:13px;line-height:20px;color:#5B5F7A">Or copy this link: ${escape(e.button.url)}</p>`
    : "";
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#F4F5FA;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
  <div style="max-width:480px;margin:0 auto;background:#fff;border-radius:20px;padding:28px">
    <p style="margin:0 0 20px;font-weight:800;font-size:18px;color:#16183A">GainsTalk</p>
    ${paragraphs}${button}
  </div></body></html>`;
}

/** Send one email. Returns false (and logs why) if it couldn't be sent. */
export async function sendEmail(e: Email): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || "GainsTalk <hello@gainstalk.com>";
  if (!key) {
    if (process.env.VERCEL) {
      console.error("Email not sent: RESEND_API_KEY is not set.");
      return false;
    }
    console.log(`[email to ${e.to}] ${e.subject}\n${e.text}${e.button ? `\n${e.button.label}: ${e.button.url}` : ""}`);
    return true;
  }
  const text = e.button ? `${e.text}\n\n${e.button.label}: ${e.button.url}` : e.text;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [e.to], subject: e.subject, text, html: html(e) }),
    cache: "no-store",
  });
  if (!res.ok) console.error(`Email not sent (${res.status}): ${await res.text().catch(() => "")}`);
  return res.ok;
}

/* ---------- The emails GainsTalk sends ---------- */

export const emails = {
  resetPassword: (to: string, url: string): Email => ({
    to,
    subject: "Reset your GainsTalk password",
    text: "Someone asked to reset the password for your GainsTalk account. If it was you, choose a new password below. The link works for 30 minutes.\n\nIf you didn't ask for this, ignore this email. Your password stays the same.",
    button: { label: "Choose a new password", url },
  }),
  verifyEmail: (to: string, name: string, url: string): Email => ({
    to,
    subject: "Confirm your email for GainsTalk",
    text: `Hi ${name || "there"}, tap below to confirm this is your email. It keeps your account safe and lets you reset your password if you forget it. The link works for 24 hours.`,
    button: { label: "Confirm my email", url },
  }),
  welcome: (to: string, name: string, url: string): Email => ({
    to,
    subject: "Welcome to GainsTalk",
    text: `Hi ${name || "there"}, welcome to GainsTalk.\n\nStart by bringing in your clients: connect Instagram or WhatsApp, or paste a chat. GainsTalk builds a profile for each client from what they send you, keeps track of what you promised, and drafts replies in your voice.\n\nIf anything is confusing, just reply to this email.`,
    button: { label: "Open GainsTalk", url },
  }),
  checkinReminder: (to: string, name: string, coach: string, url: string): Email => ({
    to,
    subject: `Time for your weekly check-in`,
    text: `Hi ${name || "there"}, it's check-in day. Tell ${coach} how your week went: it takes about 2 minutes, and you can add progress photos.`,
    button: { label: "Do my check-in", url },
  }),
  joinedTeam: (to: string, name: string, team: string, url: string): Email => ({
    to,
    subject: `You've joined ${team} on GainsTalk`,
    text: `Hi ${name || "there"}, you're now a coach on ${team}. You'll see the clients they assign to you, and your replies go out from their account.`,
    button: { label: "See your clients", url },
  }),
};
