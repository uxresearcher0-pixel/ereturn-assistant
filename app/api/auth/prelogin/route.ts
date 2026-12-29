import { fakeSalt, json, KDF_ITERATIONS, normalizeEmail, readJson } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { guard } from "@/lib/server/guard";

export const runtime = "nodejs";

/** Returns the key-derivation salt for an email (a stable fake one if there's no account). */
export async function POST(req: Request) {
  const g = await guard(true);
  if (g) return g;
  const body = await readJson(req);
  const email = normalizeEmail(body?.email);
  if (!email) return json({ error: "invalid_email" }, 400);
  const rows = await sql()`select kdf_salt, kdf_iterations from users where email = ${email}`;
  const u = rows[0] as { kdf_salt: string; kdf_iterations: number } | undefined;
  return json({ kdfSalt: u?.kdf_salt ?? fakeSalt(email), kdfIterations: u?.kdf_iterations ?? KDF_ITERATIONS });
}
