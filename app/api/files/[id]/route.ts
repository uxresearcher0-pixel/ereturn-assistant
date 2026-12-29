import { isB64, json, readJson } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { audit, ownFile, STAGES } from "@/lib/server/files";

export const runtime = "nodejs";
type P = { params: Promise<{ id: string }> };

/** Updates the encrypted profile and/or the stage. Archived files are read-only; archiving has its own route. */
export async function PATCH(req: Request, { params }: P) {
  const o = await ownFile(true, (await params).id);
  if (o.error) return o.error;
  const f = o.file!;
  if (f.stage === "archived") return json({ error: "archived" }, 423);
  if (f.delete_requested_at) return json({ error: "pending_deletion" }, 423);
  const b = await readJson(req);
  const stage = b?.stage;
  if (stage !== undefined && (typeof stage !== "string" || !STAGES.includes(stage as never) || stage === "archived")) return json({ error: "invalid_stage" }, 400);
  const hasProfile = b?.ciphertext !== undefined;
  if (hasProfile && (!isB64(b?.ciphertext, 20_000) || !isB64(b?.iv, 64) || (b?.tinTag != null && !isB64(b.tinTag, 100)))) return json({ error: "invalid_request" }, 400);
  const db = sql();
  if (hasProfile) {
    const tinTag = (b!.tinTag as string | undefined) ?? null;
    if (tinTag) {
      const dup = await db`select 1 from files where user_id = ${o.user.id} and tin_tag = ${tinTag} and id <> ${f.id}`;
      if (dup.length) return json({ error: "duplicate_tin" }, 409);
    }
    await db`update files set ciphertext = ${b!.ciphertext as string}, iv = ${b!.iv as string}, tin_tag = ${tinTag}, updated_at = now() where id = ${f.id}`;
    await audit(o.user.id, f.id, "profile_updated");
  }
  if (stage) {
    await db`update files set stage = ${stage as string}, updated_at = now() where id = ${f.id}`;
    await audit(o.user.id, f.id, `stage:${stage}`);
  }
  return json({ ok: true });
}
