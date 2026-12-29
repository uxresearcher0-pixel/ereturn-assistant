import "server-only";
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { ensureSchema, sql } from "./db";

export const SESSION_COOKIE = "er_session";
const SESSION_DAYS = 14;
export const KDF_ITERATIONS = 600_000;

const b64 = (b: Buffer) => b.toString("base64url");

/** Server-side hash of the client's auth key (which itself is derived from the password). */
export function hashAuth(authKey: string, salt?: string) {
  const s = salt ?? b64(randomBytes(16));
  const h = scryptSync(authKey, s, 32, { N: 16384, r: 8, p: 1 });
  return { hash: b64(h), salt: s };
}
export function verifyAuth(authKey: string, hash: string, salt: string) {
  const h = scryptSync(authKey, salt, 32, { N: 16384, r: 8, p: 1 });
  const want = Buffer.from(hash, "base64url");
  return want.length === h.length && timingSafeEqual(h, want);
}

/** Stable fake salt for unknown emails, so prelogin doesn't reveal who has an account. */
export function fakeSalt(email: string) {
  const pepper = process.env.SALT_PEPPER || process.env.DATABASE_URL || "ereturn";
  return b64(createHmac("sha256", pepper).update(email).digest().subarray(0, 16));
}

export function normalizeEmail(e: unknown) {
  if (typeof e !== "string") return null;
  const v = e.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254 ? v : null;
}

export function isB64(v: unknown, max = 200_000): v is string {
  return typeof v === "string" && v.length > 0 && v.length <= max && /^[A-Za-z0-9_-]+$/.test(v);
}

export async function createSession(userId: string) {
  const token = b64(randomBytes(32));
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  await sql()`insert into sessions (token_hash, user_id, expires_at) values (${tokenHash}, ${userId}, ${expires})`;
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    expires,
  });
}

export async function currentUser(): Promise<{ id: string; email: string } | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  await ensureSchema();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const rows = await sql()`select u.id, u.email from sessions s join users u on u.id = s.user_id
    where s.token_hash = ${tokenHash} and s.expires_at > now()`;
  return (rows[0] as { id: string; email: string } | undefined) ?? null;
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const tokenHash = createHash("sha256").update(token).digest("hex");
    await sql()`delete from sessions where token_hash = ${tokenHash}`;
  }
  jar.delete(SESSION_COOKIE);
}

/** Blocks cross-site form posts: mutating requests must come from this origin. */
export async function sameOrigin() {
  const h = await headers();
  const origin = h.get("origin");
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const text = await req.text();
    if (text.length > 400_000) return null;
    const v = JSON.parse(text);
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

export const MAX_FAILED = 8;
export const LOCK_MINUTES = 15;
