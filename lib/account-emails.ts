import "server-only";
import { createEmailToken } from "./accounts";
import { emails, sendEmail } from "./email";

/**
 * The emails sent around signing up. Each one is best-effort: a failed email
 * never blocks someone from getting into their account.
 */

function base(req: Request): string {
  return (process.env.APP_URL || new URL(req.url).origin).replace(/\/$/, "");
}

/** New account with a password: welcome, plus a link to confirm the email. */
export async function sendSignupEmails(req: Request, person: { id: string; email: string; name: string }, opts: { verify: boolean; team?: string }) {
  const url = base(req);
  try {
    const welcome = opts.team
      ? emails.joinedTeam(person.email, person.name, opts.team, `${url}/today`)
      : emails.welcome(person.email, person.name, `${url}/welcome`);
    await sendEmail(welcome);
    if (opts.verify) await sendVerifyEmail(req, person);
  } catch (e) {
    console.error("Signup emails failed:", e);
  }
}

export async function sendVerifyEmail(req: Request, person: { id: string; email: string; name: string }): Promise<boolean> {
  const token = await createEmailToken(person.id, "verify_email", 24 * 60);
  return sendEmail(emails.verifyEmail(person.email, person.name, `${base(req)}/api/email/verify/${token}`));
}

export async function sendResetEmail(req: Request, person: { id: string; email: string }): Promise<boolean> {
  const token = await createEmailToken(person.id, "reset_password", 30);
  return sendEmail(emails.resetPassword(person.email, `${base(req)}/reset/${token}`));
}
