import { toBase64 } from "./secret-box";

/**
 * Sends one Web Push message: the payload is encrypted to the browser's keys
 * (RFC 8291, aes128gcm) and signed for the push service with the install's own
 * key pair (VAPID, RFC 8292). It's all WebCrypto, so there's no library to keep
 * in step with the Workers runtime.
 */

/** Where one device receives pushes, as the browser gave it when push was turned on. */
export interface PushTarget {
  endpoint: string;
  /** The browser's public key, base64url. */
  p256dh: string;
  /** The browser's auth secret, base64url. */
  auth: string;
}

/** The install's VAPID key pair, ready to sign with. */
export interface VapidSigner {
  /** The public key, raw and base64url: the browser subscribes with it. */
  publicKey: string;
  privateKey: CryptoKey;
  /** Who runs the install, for the push service: the install's https address. */
  subject: string;
}

/** "gone" means the push service no longer knows the device, so it should be forgotten. */
export type PushResult = "sent" | "gone" | "failed";

/** One encrypted record holds the whole payload; 4096 is what the spec suggests. */
const RECORD_SIZE = 4096;

/** A notification still matters for a few hours: a device that comes online later still gets it. */
const TIME_TO_LIVE_SECONDS = 6 * 60 * 60;

/** How long the push service accepts one signature. The spec allows up to 24 hours. */
const SIGNATURE_LIFETIME_SECONDS = 12 * 60 * 60;

const encoder = new TextEncoder();

function encode(text: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(encoder.encode(text));
}

function joinBytes(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let length = 0;
  for (const part of parts) {
    length += part.length;
  }
  const joined = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
}

export function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, inputKey: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey("raw", inputKey, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8);
  return new Uint8Array(bits);
}

/** The payload encrypted to one browser: a header (salt, record size, our one-off public key), then the ciphertext. */
async function encryptFor(target: PushTarget, payload: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const browserPublicKey = fromBase64Url(target.p256dh);
  const authSecret = fromBase64Url(target.auth);

  // A new key pair for every message, so no two messages share a key.
  const oneOff = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const oneOffPublicKey = new Uint8Array((await crypto.subtle.exportKey("raw", oneOff.publicKey)) as ArrayBuffer);
  const browserKey = await crypto.subtle.importKey("raw", browserPublicKey, { name: "ECDH", namedCurve: "P-256" }, false, []);
  // The Workers types spell ECDH's `public` as `$public` (a C++ escape); the runtime reads `public`, as the standard says.
  const ecdh = { name: "ECDH", public: browserKey } as unknown as SubtleCryptoDeriveKeyAlgorithm;
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits(ecdh, oneOff.privateKey, 256));

  const keyInfo = joinBytes(encode("WebPush: info\u0000"), browserPublicKey, oneOffPublicKey);
  const inputKey = await hkdf(authSecret, sharedSecret, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const contentKey = await hkdf(salt, inputKey, encode("Content-Encoding: aes128gcm\u0000"), 16);
  const nonce = await hkdf(salt, inputKey, encode("Content-Encoding: nonce\u0000"), 12);

  // 2 marks the last (and only) record.
  const plaintext = joinBytes(payload, new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["encrypt"]);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, plaintext));

  const header = new Uint8Array(16 + 4 + 1 + oneOffPublicKey.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = oneOffPublicKey.length;
  header.set(oneOffPublicKey, 21);
  return joinBytes(header, ciphertext);
}

/** The Authorization header: a short-lived ES256 token for the push service's origin, and our public key. */
async function vapidAuthorization(endpoint: string, signer: VapidSigner, now: Date): Promise<string> {
  const header = toBase64Url(encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = {
    aud: new URL(endpoint).origin,
    exp: Math.floor(now.getTime() / 1000) + SIGNATURE_LIFETIME_SECONDS,
    sub: signer.subject,
  };
  const unsigned = `${header}.${toBase64Url(encode(JSON.stringify(claims)))}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signer.privateKey, encode(unsigned));
  return `vapid t=${unsigned}.${toBase64Url(new Uint8Array(signature))}, k=${signer.publicKey}`;
}

export async function sendPush(target: PushTarget, payload: unknown, signer: VapidSigner, now: Date): Promise<PushResult> {
  try {
    const body = await encryptFor(target, encode(JSON.stringify(payload)));
    const response = await fetch(target.endpoint, {
      method: "POST",
      headers: {
        Authorization: await vapidAuthorization(target.endpoint, signer, now),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(TIME_TO_LIVE_SECONDS),
        Urgency: "high",
      },
      body,
    });
    if (response.ok) {
      return "sent";
    }
    if (response.status === 404 || response.status === 410) {
      return "gone";
    }
    console.error(`Push service answered ${response.status} for ${new URL(target.endpoint).host}: ${await response.text()}`);
    return "failed";
  } catch (error) {
    console.error("Elegant Support couldn't send a push notification", error);
    return "failed";
  }
}

/** A new VAPID key pair: the public key raw and base64url, the private key as JWK text. */
export async function generateVapidKeys(): Promise<{ publicKey: string; privateKeyJwk: string }> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const publicKey = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  const privateKey = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return { publicKey: toBase64Url(publicKey), privateKeyJwk: JSON.stringify(privateKey) };
}

export async function importVapidPrivateKey(privateKeyJwk: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("jwk", JSON.parse(privateKeyJwk) as JsonWebKey, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
}
