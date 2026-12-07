import "server-only";
import crypto from "node:crypto";

/**
 * Encrypts tokens before they're saved (AES-256-GCM), so a database leak
 * doesn't leak working Instagram access.
 *
 * Key: DATA_ENCRYPTION_KEY (any long random string; `openssl rand -base64 32`).
 * Without it, a key is derived from APP_PASSWORD and AUTH_SECRET, which means
 * changing those makes saved tokens unreadable and coaches reconnect Instagram.
 */

const PREFIX = "v1";

function key(): Buffer {
  const material =
    process.env.DATA_ENCRYPTION_KEY?.trim() ||
    `${process.env.APP_PASSWORD ?? ""}|${process.env.AUTH_SECRET ?? ""}|gainstalk-data-v1`;
  return crypto.createHash("sha256").update(material).digest();
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [PREFIX, iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

/** The original text, or null if the key changed or the value was tampered with. */
export function decryptSecret(stored: string): string | null {
  const [prefix, iv, tag, body] = stored.split(".");
  if (prefix !== PREFIX || !iv || !tag || !body) return null;
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
