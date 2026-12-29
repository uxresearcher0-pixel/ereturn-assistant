import { currentUser, json } from "@/lib/server/auth";
import { dbConfigured, sql } from "@/lib/server/db";
import { guard } from "@/lib/server/guard";

export const runtime = "nodejs";

/** Who is signed in, plus what the browser needs to unlock the vault with the password. */
export async function GET() {
  if (!dbConfigured()) return json({ available: false, user: null });
  const g = await guard(false);
  if (g) return g;
  const u = await currentUser();
  if (!u) return json({ available: true, user: null });
  const r = (await sql()`select kdf_salt, kdf_iterations, wrapped_key from users where id = ${u.id}`)[0];
  return json({ available: true, user: { email: u.email, kdfSalt: r.kdf_salt, kdfIterations: r.kdf_iterations, wrappedKey: r.wrapped_key } });
}
