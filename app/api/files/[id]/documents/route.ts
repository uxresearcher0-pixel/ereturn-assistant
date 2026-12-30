import { headers } from "next/headers";
import { isB64, json } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { blobEnabled, delDocs, putDoc } from "@/lib/server/blob";
import { audit, ownFile } from "@/lib/server/files";

export const runtime = "nodejs";

/** Vercel functions accept ~4.5 MB per request; encryption adds 28 bytes. */
const MAX_DOC_BYTES = 4 * 1024 * 1024 + 64;
const MAX_ACCOUNT_BYTES = 100 * 1024 * 1024;
const MAX_PER_FILE = 60;
type P = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: P) {
  const o = await ownFile(false, (await params).id);
  if (o.error) return o.error;
  const rows = await sql()`select id, meta_ct, meta_iv, size, created_at from documents where file_id = ${o.file!.id} order by created_at desc`;
  return json({ documents: rows.map((r) => ({ id: r.id, metaCt: r.meta_ct, metaIv: r.meta_iv, size: r.size, createdAt: r.created_at })) });
}

/** Body: the encrypted bytes (application/octet-stream). Header X-Doc-Meta: "<iv>.<ciphertext>" of the encrypted metadata. */
export async function POST(req: Request, { params }: P) {
  const o = await ownFile(true, (await params).id);
  if (o.error) return o.error;
  const f = o.file!;
  if (f.stage === "archived") return json({ error: "archived" }, 423);
  if (f.delete_requested_at) return json({ error: "pending_deletion" }, 423);
  const [metaIv, metaCt] = ((await headers()).get("x-doc-meta") ?? "").split(".");
  if (!isB64(metaIv, 64) || !isB64(metaCt, 4000)) return json({ error: "invalid_request" }, 400);
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_DOC_BYTES) return json({ error: "too_large" }, 413);
  const body = Buffer.from(await req.arrayBuffer());
  if (body.length < 29 || body.length > MAX_DOC_BYTES) return json({ error: body.length > MAX_DOC_BYTES ? "too_large" : "invalid_request" }, body.length > MAX_DOC_BYTES ? 413 : 400);
  const db = sql();
  const usage = (await db`select coalesce(sum(d.size), 0)::bigint as used, count(*) filter (where d.file_id = ${f.id})::int as here
    from documents d join files x on x.id = d.file_id where x.user_id = ${o.user.id}`)[0];
  if (Number(usage.used) + body.length > MAX_ACCOUNT_BYTES) return json({ error: "quota" }, 413);
  if (usage.here >= MAX_PER_FILE) return json({ error: "too_many" }, 413);
  const key = blobEnabled() ? await putDoc(f.id, body) : null;
  let r;
  try {
    r = (await db`insert into documents (file_id, meta_ct, meta_iv, body, blob_key, size)
      values (${f.id}, ${metaCt}, ${metaIv}, ${key ? null : body}, ${key}, ${body.length}) returning id, created_at`)[0];
  } catch (e) {
    await delDocs([key]);
    throw e;
  }
  await db`update files set updated_at = now() where id = ${f.id}`;
  await audit(o.user.id, f.id, "document_added");
  return json({ id: r.id, createdAt: r.created_at }, 201);
}
