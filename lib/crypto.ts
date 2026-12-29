/**
 * End-to-end encryption for backups (Web Crypto only).
 *
 * password ──PBKDF2-SHA256 (600k)──▶ master ──HKDF──▶ authKey  (sent to server, which stores only a scrypt hash)
 *                                              └─HKDF──▶ wrapKey  (never leaves the browser)
 * dataKey (random 256-bit) encrypts every return with AES-GCM; it is stored on the server only
 * wrapped by wrapKey, and a second time wrapped by a key derived from the one-time recovery code.
 */
const enc = new TextEncoder();
const dec = new TextDecoder();

export const b64 = {
  to(buf: ArrayBuffer | Uint8Array) {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = "";
    bytes.forEach((b) => (s += String.fromCharCode(b)));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  from(s: string) {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  },
};

const subtle = () => globalThis.crypto.subtle;
const random = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));

async function hkdfPair(ikm: Uint8Array, salt: Uint8Array) {
  const base = await subtle().importKey("raw", ikm as BufferSource, "HKDF", false, ["deriveBits", "deriveKey"]);
  const authBits = await subtle().deriveBits({ name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: enc.encode("ereturn/auth") }, base, 256);
  const wrapKey = await subtle().deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: enc.encode("ereturn/wrap") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
  return { authKey: b64.to(authBits), wrapKey };
}

export async function fromPassword(password: string, kdfSalt: string, iterations: number) {
  const pw = await subtle().importKey("raw", enc.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const master = await subtle().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: b64.from(kdfSalt) as BufferSource, iterations }, pw, 256);
  return hkdfPair(new Uint8Array(master), enc.encode("ereturn/password"));
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I
export function newRecoveryCode() {
  const bytes = random(20);
  let out = "";
  bytes.forEach((b) => (out += ALPHABET[b % 32]));
  return out.match(/.{4}/g)!.join("-"); // e.g. 7KQM-…, 100 bits
}
export function normalizeCode(code: string) {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}
export async function fromRecoveryCode(code: string, email: string) {
  return hkdfPair(enc.encode(normalizeCode(code)), enc.encode(`ereturn/recovery/${email}`));
}

export function newSalt() {
  return b64.to(random(16));
}
export function newDataKey() {
  return random(32);
}

async function aesKey(raw: Uint8Array) {
  return subtle().importKey("raw", raw as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function wrap(dataKey: Uint8Array, wrapKey: CryptoKey): Promise<string> {
  const iv = random(12);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv: iv as BufferSource }, wrapKey, dataKey as BufferSource);
  return b64.to(iv) + b64.to(ct); // iv is always 12 bytes = 16 chars
}
export async function unwrap(wrapped: string, wrapKey: CryptoKey) {
  const iv = wrapped.slice(0, 16), ct = wrapped.slice(16);
  return new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: b64.from(iv) as BufferSource }, wrapKey, b64.from(ct) as BufferSource));
}

export async function encryptJson(dataKey: Uint8Array, value: unknown) {
  const iv = random(12);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv: iv as BufferSource }, await aesKey(dataKey), enc.encode(JSON.stringify(value)));
  return { iv: b64.to(iv), ciphertext: b64.to(ct) };
}
export async function decryptJson<T>(dataKey: Uint8Array, ciphertext: string, iv: string): Promise<T> {
  const pt = await subtle().decrypt({ name: "AES-GCM", iv: b64.from(iv) as BufferSource }, await aesKey(dataKey), b64.from(ciphertext) as BufferSource);
  return JSON.parse(dec.decode(pt));
}

/** Bangladesh e-TIN: 12 digits. Accepts Bangla digits, spaces and dashes. Returns null if not valid. */
export function normalizeTin(v: string) {
  const d = v.replace(/[০-৯]/g, (c) => String("০১২৩৪৫৬৭৮৯".indexOf(c))).replace(/[\s-]/g, "");
  return /^\d{12}$/.test(d) ? d : null;
}

/**
 * Keyed fingerprint of a TIN (HMAC with a key derived from the account's data key). The server uses it
 * only to refuse a second file with the same TIN; without the data key it can't be turned back into a TIN.
 */
export async function tinTag(dataKey: Uint8Array, tin: string) {
  const base = await subtle().importKey("raw", dataKey as BufferSource, "HKDF", false, ["deriveKey"]);
  const k = await subtle().deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("ereturn/tin"), info: enc.encode("ereturn/tin-tag") },
    base,
    { name: "HMAC", hash: "SHA-256", length: 256 },
    false,
    ["sign"]
  );
  return b64.to(await subtle().sign("HMAC", k, enc.encode(tin)));
}

/** Encrypts raw bytes: output is iv (12 bytes) followed by AES-GCM ciphertext. */
export async function encryptBytes(dataKey: Uint8Array, bytes: Uint8Array) {
  const iv = random(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv: iv as BufferSource }, await aesKey(dataKey), bytes as BufferSource));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}
export async function decryptBytes(dataKey: Uint8Array, blob: Uint8Array) {
  return new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: blob.slice(0, 12) as BufferSource }, await aesKey(dataKey), blob.slice(12) as BufferSource));
}

export const randomToken = (n = 32) => b64.to(random(n));
export async function sha256b64(s: string) {
  return b64.to(await subtle().digest("SHA-256", enc.encode(s) as BufferSource));
}
