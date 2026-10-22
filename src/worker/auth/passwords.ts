import { bytesToHex } from "./tokens";

/**
 * Passwords are stored as PBKDF2-SHA-256 hashes, made with standard WebCrypto, so
 * the same code runs in the Worker and in Node (the seed script). 100,000 iterations
 * is the most the Workers runtime allows (above it deriveBits throws); OWASP asks for
 * more, so the count is stored with each hash and can be raised when the platform allows.
 *
 * Stored as one string: "pbkdf2-sha256$<iterations>$<salt hex>$<hash hex>".
 */

const ALGORITHM = "pbkdf2-sha256";
const ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, HASH_BITS);
  return new Uint8Array(bits);
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

/** Compares every byte whatever the first difference, so the time taken doesn't hint at the hash. */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) {
    difference |= a[index] ^ b[index];
  }
  return difference === 0;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derive(password, salt, ITERATIONS);
  return [ALGORITHM, String(ITERATIONS), bytesToHex(salt), bytesToHex(hash)].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algorithm, iterations, saltHex, hashHex] = stored.split("$");
  if (algorithm !== ALGORITHM) {
    return false;
  }
  const expected = hexToBytes(hashHex);
  const actual = await derive(password, hexToBytes(saltHex), Number(iterations));
  return sameBytes(actual, expected);
}
