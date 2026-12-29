import { json, readJson } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { audit, isLocked, ownFile, reauth, UNDO_DAYS } from "@/lib/server/files";

export const runtime = "nodejs";

/**
 * Requests deletion. Needs the password again (re-derived auth key) and the file's TIN typed again
 * (sent as the same keyed hash). Archived files stay locked until their retention date. The file is
 * only marked; it can be restored for UNDO_DAYS and is purged after that.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await ownFile(true, (await params).id);
  if (o.error) return o.error;
  const f = o.file!;
  if (isLocked(f.retain_until)) return json({ error: "retention", retainUntil: f.retain_until }, 423);
  const b = await readJson(req);
  if (!(await reauth(o.user.id, b?.authKey))) return json({ error: "wrong_credentials" }, 401);
  if (f.tin_tag && b?.tinTag !== f.tin_tag) return json({ error: "tin_mismatch" }, 400);
  await sql()`update files set delete_requested_at = now() where id = ${f.id}`;
  await audit(o.user.id, f.id, "delete_requested");
  return json({ ok: true, undoDays: UNDO_DAYS });
}
