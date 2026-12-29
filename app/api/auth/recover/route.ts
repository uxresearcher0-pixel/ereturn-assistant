import { createSession, hashAuth, isB64, json, LOCK_MINUTES, MAX_FAILED, normalizeEmail, readJson, verifyAuth } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { guard } from "@/lib/server/guard";

export const runtime = "nodejs";

type U = { id: string; recovery_auth_hash: string; recovery_auth_salt: string; recovery_wrapped_key: string; failed_attempts: number; locked_until: Date | null };

/**
 * Step 1 (recoveryAuthKey only): returns the data key wrapped with the recovery code.
 * Step 2 (+ new password material): replaces the password, signs out other devices.
 */
export async function POST(req: Request) {
  const g = await guard(true);
  if (g) return g;
  const b = await readJson(req);
  const email = normalizeEmail(b?.email);
  if (!email || !isB64(b?.recoveryAuthKey, 2000)) return json({ error: "invalid_request" }, 400);
  const db = sql();
  const u = (await db`select id, recovery_auth_hash, recovery_auth_salt, recovery_wrapped_key, failed_attempts, locked_until
    from users where email = ${email}`)[0] as U | undefined;
  if (u?.locked_until && u.locked_until > new Date()) return json({ error: "locked" }, 429);
  if (!u || !verifyAuth(b!.recoveryAuthKey as string, u.recovery_auth_hash, u.recovery_auth_salt)) {
    if (u) {
      const n = u.failed_attempts + 1;
      await db`update users set failed_attempts = ${n >= MAX_FAILED ? 0 : n},
        locked_until = ${n >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60e3) : null} where id = ${u.id}`;
    }
    return json({ error: "wrong_credentials" }, 401);
  }
  const { newKdfSalt, newAuthKey, newWrappedKey } = b!;
  if (newKdfSalt === undefined) return json({ recoveryWrappedKey: u.recovery_wrapped_key });
  if (![newKdfSalt, newAuthKey, newWrappedKey].every((v) => isB64(v, 2000))) return json({ error: "invalid_request" }, 400);
  const auth = hashAuth(newAuthKey as string);
  await db.begin(async (tx) => {
    await tx`update users set kdf_salt = ${newKdfSalt as string}, auth_hash = ${auth.hash}, auth_salt = ${auth.salt},
      wrapped_key = ${newWrappedKey as string}, failed_attempts = 0, locked_until = null where id = ${u.id}`;
    await tx`delete from sessions where user_id = ${u.id}`;
  });
  await createSession(u.id);
  return json({ ok: true });
}
