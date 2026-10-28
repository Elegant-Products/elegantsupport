import { RequestError } from "./errors";

/**
 * Encrypts secrets the database keeps for a workspace, like the AI teammate's
 * provider API key, with AES-256-GCM from WebCrypto.
 *
 * - The key is the SETTINGS_ENCRYPTION_KEY secret: 32 random bytes, base64.
 *   It lives in the Worker's secrets, never in D1, so a copy of the database
 *   alone can't read the keys.
 * - Each value gets a fresh 12-byte IV. What it's for (like "ws_123:ai") is
 *   bound in as additional data, so a value copied to another workspace or
 *   another field doesn't decrypt.
 * - Stored as "v1.<iv>.<ciphertext>", both base64, so the scheme can change later.
 */

const VERSION = "v1";
const IV_BYTES = 12;
const KEY_BYTES = 32;

/** Bytes as base64. Store connectors use it for HTTP Basic credentials too. */
export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** The secret's 32 bytes, or null when it's missing or isn't 32 bytes of base64. */
function readKeyBytes(secret: string): Uint8Array<ArrayBuffer> | null {
  if (!secret) {
    return null;
  }
  try {
    const bytes = fromBase64(secret);
    if (bytes.length !== KEY_BYTES) {
      return null;
    }
    return bytes;
  } catch {
    return null;
  }
}

/** The secret as an AES-GCM key. Without it, the server can't keep secrets, and says so. */
async function importKey(secret: string): Promise<CryptoKey> {
  const raw = readKeyBytes(secret);
  if (raw === null) {
    console.error("SETTINGS_ENCRYPTION_KEY is missing or isn't 32 bytes of base64. See src/worker/README.md → Secrets.");
    throw new RequestError(501, "This server isn't set up to store API keys yet. Ask whoever runs Elegant Support to set SETTINGS_ENCRYPTION_KEY.");
  }
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(secret: string, plaintext: string, context: string): Promise<string> {
  const key = await importKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const additionalData = new TextEncoder().encode(context);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, key, new TextEncoder().encode(plaintext));
  return `${VERSION}.${toBase64(iv)}.${toBase64(new Uint8Array(ciphertext))}`;
}

/** The plaintext of a value encryptSecret made for the same context. Throws if it was changed or belongs elsewhere. */
export async function decryptSecret(secret: string, stored: string, context: string): Promise<string> {
  const [version, iv, ciphertext] = stored.split(".");
  if (version !== VERSION || !iv || !ciphertext) {
    throw new Error("Not a value encryptSecret made.");
  }
  const key = await importKey(secret);
  const additionalData = new TextEncoder().encode(context);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(iv), additionalData }, key, fromBase64(ciphertext));
  return new TextDecoder().decode(plaintext);
}
