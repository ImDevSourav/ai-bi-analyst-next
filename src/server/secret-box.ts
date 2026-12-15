import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const MIN_SECRET_LENGTH = 32;
const KEY_PURPOSE = "alert-settings:v1";
const SEPARATOR = ".";

/** A key for this purpose only, derived from the app secret, so it differs from every other use of that secret. */
function deriveKey(secret: string): Buffer {
  if (secret.length < MIN_SECRET_LENGTH) throw new Error(`BETTER_AUTH_SECRET must be at least ${MIN_SECRET_LENGTH} characters to protect stored credentials`);
  return createHash("sha256").update(`${KEY_PURPOSE}\0${secret}`).digest();
}

const appSecret = (): string => process.env.BETTER_AUTH_SECRET ?? "";

/** Encrypts a credential for storage. Output is `iv.tag.ciphertext` (base64url). */
export function seal(plaintext: string, secret: string = appSecret()): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, deriveKey(secret), iv);
  const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((part) => part.toString("base64url")).join(SEPARATOR);
}

/** Throws if the value was altered or was sealed with a different secret. */
export function unseal(sealed: string, secret: string = appSecret()): string {
  const [iv, tag, body] = sealed.split(SEPARATOR).map((part) => Buffer.from(part, "base64url"));
  if (!iv || !tag || !body) throw new Error("stored credential is malformed");
  const decipher = createDecipheriv(ALGORITHM, deriveKey(secret), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
}
