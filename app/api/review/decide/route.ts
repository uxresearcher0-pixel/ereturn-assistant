import { isB64, json, readJson } from "@/lib/server/auth";
import { guard } from "@/lib/server/guard";
import { sql } from "@/lib/server/db";
import { audit } from "@/lib/server/files";
import { liveShare } from "@/lib/server/shares";

export const runtime = "nodejs";

/** Public: the taxpayer approves the draft or asks for changes. One answer per link. The note is encrypted with the share key. */
export async function POST(req: Request) {
  const g = await guard(true);
  if (g) return g;
  const b = await readJson(req);
  const decision = b?.decision;
  if ((decision !== "approved" && decision !== "changes") || !isB64(b?.noteCt, 20_000) || !isB64(b?.noteIv, 64)) return json({ error: "invalid_request" }, 400);
  const s = await liveShare(b?.token);
  if (!s) return json({ error: "not_found" }, 404);
  const db = sql();
  const r = await db`update shares set decision = ${decision}, note_ct = ${b!.noteCt as string}, note_iv = ${b!.noteIv as string}, decided_at = now()
    where id = ${s.id} and decision is null returning decided_at`;
  if (!r.length) return json({ error: "already_decided" }, 409);
  if (decision === "approved") await db`update files set stage = 'approved', updated_at = now() where id = ${s.file_id} and stage in ('draft', 'ready')`;
  else await db`update files set stage = 'draft', updated_at = now() where id = ${s.file_id} and stage in ('ready', 'approved')`;
  await audit(s.user_id, s.file_id, `client_${decision}`);
  return json({ ok: true, decidedAt: r[0].decided_at });
}
