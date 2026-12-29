import { createSession, hashAuth, isB64, json, KDF_ITERATIONS, normalizeEmail, readJson } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { guard } from "@/lib/server/guard";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const g = await guard(true);
  if (g) return g;
  const b = await readJson(req);
  const email = normalizeEmail(b?.email);
  const { kdfSalt, authKey, wrappedKey, recoveryAuthKey, recoveryWrappedKey } = b ?? {};
  if (!email || ![kdfSalt, authKey, wrappedKey, recoveryAuthKey, recoveryWrappedKey].every((v) => isB64(v, 2000)))
    return json({ error: "invalid_request" }, 400);
  const auth = hashAuth(authKey as string);
  const rec = hashAuth(recoveryAuthKey as string);
  const rows = await sql()`insert into users (email, kdf_salt, kdf_iterations, auth_hash, auth_salt, wrapped_key,
      recovery_auth_hash, recovery_auth_salt, recovery_wrapped_key)
    values (${email}, ${kdfSalt as string}, ${KDF_ITERATIONS}, ${auth.hash}, ${auth.salt}, ${wrappedKey as string},
      ${rec.hash}, ${rec.salt}, ${recoveryWrappedKey as string})
    on conflict (email) do nothing returning id`;
  if (!rows.length) return json({ error: "email_taken" }, 409);
  await createSession(rows[0].id as string);
  return json({ ok: true });
}
