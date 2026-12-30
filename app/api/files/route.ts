import { isB64, json, readJson } from "@/lib/server/auth";
import { delDocs, docKeysOf } from "@/lib/server/blob";
import { sql } from "@/lib/server/db";
import { audit, ownFile, UNDO_DAYS } from "@/lib/server/files";

export const runtime = "nodejs";

/** Lists the user's tax files (encrypted profiles + stage/dates). Purges files whose undo window has passed. */
export async function GET() {
  const o = await ownFile(false);
  if (o.error) return o.error;
  const db = sql();
  const due = await db`select id from files where user_id = ${o.user.id} and delete_requested_at < now() - make_interval(days => ${UNDO_DAYS})`;
  const keys = await docKeysOf({ fileIds: due.map((d) => d.id as string) });
  const gone = due.length ? await db`delete from files where id = any(${due.map((d) => d.id as string)}) returning id` : [];
  await delDocs(keys);
  for (const g of gone) await audit(o.user.id, g.id, "purged");
  const files = await db`select id, ciphertext, iv, stage, archived_at, retain_until, delete_requested_at, created_at, updated_at
    from files where user_id = ${o.user.id} order by updated_at desc`;
  const years = await db`select r.file_id, r.assessment_year, r.status, r.version, r.updated_at from file_returns r
    join files f on f.id = r.file_id where f.user_id = ${o.user.id}`;
  const shares = await db`select distinct on (s.file_id) s.file_id, s.decision, s.decided_at, s.expires_at, s.revoked_at from shares s
    join files f on f.id = s.file_id where f.user_id = ${o.user.id} order by s.file_id, s.created_at desc`;
  return json({
    undoDays: UNDO_DAYS,
    files: files.map((f) => ({
      id: f.id,
      ciphertext: f.ciphertext,
      iv: f.iv,
      stage: f.stage,
      archivedAt: f.archived_at,
      retainUntil: f.retain_until ? new Date(f.retain_until).toISOString().slice(0, 10) : null,
      deleteRequestedAt: f.delete_requested_at,
      createdAt: f.created_at,
      updatedAt: f.updated_at,
      approval: (() => {
        const s = shares.find((x) => x.file_id === f.id);
        if (!s) return null;
        const state = s.decision ?? (s.revoked_at ? "revoked" : new Date(s.expires_at) < new Date() ? "expired" : "waiting");
        return { state, decidedAt: s.decided_at };
      })(),
      returns: years.filter((y) => y.file_id === f.id).map((y) => ({ year: y.assessment_year, status: y.status, version: y.version, updatedAt: y.updated_at })),
    })),
  });
}

/** Creates a tax file. `tinTag` is a keyed hash of the TIN made in the browser, used only to block duplicates. */
export async function POST(req: Request) {
  const o = await ownFile(true);
  if (o.error) return o.error;
  const b = await readJson(req);
  if (!isB64(b?.ciphertext, 20_000) || !isB64(b?.iv, 64) || (b?.tinTag != null && !isB64(b.tinTag, 100))) return json({ error: "invalid_request" }, 400);
  const tinTag = (b!.tinTag as string | undefined) ?? null;
  if (tinTag) {
    const dup = await sql()`select 1 from files where user_id = ${o.user.id} and tin_tag = ${tinTag}`;
    if (dup.length) return json({ error: "duplicate_tin" }, 409);
  }
  const r = (await sql()`insert into files (user_id, ciphertext, iv, tin_tag) values (${o.user.id}, ${b!.ciphertext as string}, ${b!.iv as string}, ${tinTag}) returning id`)[0];
  await audit(o.user.id, r.id, "created");
  return json({ id: r.id }, 201);
}
