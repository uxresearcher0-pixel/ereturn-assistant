import { createSession, isB64, json, LOCK_MINUTES, MAX_FAILED, normalizeEmail, readJson, verifyAuth } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { guard } from "@/lib/server/guard";

export const runtime = "nodejs";

type U = { id: string; auth_hash: string; auth_salt: string; wrapped_key: string; failed_attempts: number; locked_until: Date | null };

export async function POST(req: Request) {
  const g = await guard(true);
  if (g) return g;
  const b = await readJson(req);
  const email = normalizeEmail(b?.email);
  if (!email || !isB64(b?.authKey, 2000)) return json({ error: "invalid_request" }, 400);
  const db = sql();
  const u = (await db`select id, auth_hash, auth_salt, wrapped_key, failed_attempts, locked_until from users where email = ${email}`)[0] as U | undefined;
  if (u?.locked_until && u.locked_until > new Date()) return json({ error: "locked", until: u.locked_until }, 429);
  if (!u || !verifyAuth(b!.authKey as string, u.auth_hash, u.auth_salt)) {
    if (u) {
      const n = u.failed_attempts + 1;
      await db`update users set failed_attempts = ${n >= MAX_FAILED ? 0 : n},
        locked_until = ${n >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60e3) : null} where id = ${u.id}`;
    }
    return json({ error: "wrong_credentials" }, 401);
  }
  await db`update users set failed_attempts = 0, locked_until = null where id = ${u.id}`;
  await createSession(u.id);
  return json({ wrappedKey: u.wrapped_key });
}
