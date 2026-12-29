import { json } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { audit, ownFile, UUID } from "@/lib/server/files";

export const runtime = "nodejs";
type P = { params: Promise<{ id: string; share: string }> };

/** Revokes a link: it stops working at once. */
export async function DELETE(_req: Request, { params }: P) {
  const { id, share } = await params;
  const o = await ownFile(true, id);
  if (o.error) return o.error;
  if (!UUID.test(share)) return json({ error: "not_found" }, 404);
  const r = await sql()`update shares set revoked_at = coalesce(revoked_at, now()) where id = ${share} and file_id = ${o.file!.id} returning id`;
  if (!r.length) return json({ error: "not_found" }, 404);
  await audit(o.user.id, o.file!.id, "share_revoked");
  return json({ ok: true });
}
