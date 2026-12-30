import { endSession, json, readJson } from "@/lib/server/auth";
import { delDocs, docKeysOf } from "@/lib/server/blob";
import { sql } from "@/lib/server/db";
import { ownFile, reauth } from "@/lib/server/files";

export const runtime = "nodejs";

/** Deletes the account and all its data. Needs the password again; refused while any archived file is still locked. */
export async function POST(req: Request) {
  const o = await ownFile(true);
  if (o.error) return o.error;
  const b = await readJson(req);
  if (!(await reauth(o.user.id, b?.authKey))) return json({ error: "wrong_credentials" }, 401);
  const locked = await sql()`select retain_until from files where user_id = ${o.user.id} and retain_until >= current_date order by retain_until desc limit 1`;
  if (locked.length) return json({ error: "retention", retainUntil: new Date(locked[0].retain_until).toISOString().slice(0, 10) }, 423);
  const keys = await docKeysOf({ userId: o.user.id });
  await sql()`delete from users where id = ${o.user.id}`;
  await delDocs(keys);
  await endSession();
  return json({ ok: true });
}
