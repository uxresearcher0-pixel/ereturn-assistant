import { json } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { audit, ownFile } from "@/lib/server/files";

export const runtime = "nodejs";

/** Cancels a pending deletion. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await ownFile(true, (await params).id);
  if (o.error) return o.error;
  await sql()`update files set delete_requested_at = null where id = ${o.file!.id}`;
  await audit(o.user.id, o.file!.id, "delete_cancelled");
  return json({ ok: true });
}
