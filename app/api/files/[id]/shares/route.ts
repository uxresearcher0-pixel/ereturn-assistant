import { isB64, json, readJson } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { audit, ownFile } from "@/lib/server/files";
import { SHARE_DAYS } from "@/lib/server/shares";

export const runtime = "nodejs";
type P = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: P) {
  const o = await ownFile(false, (await params).id);
  if (o.error) return o.error;
  const rows = await sql()`select id, key_ct, key_iv, created_at, expires_at, revoked_at, decision, note_ct, note_iv, decided_at
    from shares where file_id = ${o.file!.id} order by created_at desc limit 20`;
  return json({
    shares: rows.map((r) => ({
      id: r.id, keyCt: r.key_ct, keyIv: r.key_iv, createdAt: r.created_at, expiresAt: r.expires_at, revokedAt: r.revoked_at,
      decision: r.decision, noteCt: r.note_ct, noteIv: r.note_iv, decidedAt: r.decided_at,
    })),
  });
}

/** Creates an approval link. Any earlier link for this file that is still waiting is revoked: one live draft at a time. */
export async function POST(req: Request, { params }: P) {
  const o = await ownFile(true, (await params).id);
  if (o.error) return o.error;
  const f = o.file!;
  if (f.stage === "archived") return json({ error: "archived" }, 423);
  if (f.delete_requested_at) return json({ error: "pending_deletion" }, 423);
  const b = await readJson(req);
  if (!isB64(b?.ciphertext, 300_000) || !isB64(b?.iv, 64) || !isB64(b?.keyCt, 2000) || !isB64(b?.keyIv, 64) || !isB64(b?.tokenHash, 64)) {
    return json({ error: "invalid_request" }, 400);
  }
  const db = sql();
  await db`update shares set revoked_at = now() where file_id = ${f.id} and revoked_at is null and decision is null`;
  const r = (await db`insert into shares (file_id, token_hash, ciphertext, iv, key_ct, key_iv, expires_at)
    values (${f.id}, ${b!.tokenHash as string}, ${b!.ciphertext as string}, ${b!.iv as string}, ${b!.keyCt as string}, ${b!.keyIv as string},
      now() + make_interval(days => ${SHARE_DAYS}))
    returning id, expires_at`)[0];
  if (f.stage === "draft") await db`update files set stage = 'ready', updated_at = now() where id = ${f.id}`;
  await audit(o.user.id, f.id, "share_created");
  return json({ id: r.id, expiresAt: r.expires_at }, 201);
}
