import { json, readJson } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { delDocs, readDoc } from "@/lib/server/blob";
import { audit, ownFile, reauth, UUID } from "@/lib/server/files";

export const runtime = "nodejs";
type P = { params: Promise<{ id: string; doc: string }> };

/** Returns the encrypted bytes; the browser decrypts them. */
export async function GET(_req: Request, { params }: P) {
  const { id, doc } = await params;
  const o = await ownFile(false, id);
  if (o.error) return o.error;
  if (!UUID.test(doc)) return json({ error: "not_found" }, 404);
  const r = (await sql()`select body, blob_key from documents where id = ${doc} and file_id = ${o.file!.id}`)[0];
  if (!r) return json({ error: "not_found" }, 404);
  const data = r.blob_key ? await readDoc(r.blob_key as string) : new Uint8Array(r.body as Buffer);
  if (!data) return json({ error: "not_found" }, 404);
  await audit(o.user.id, o.file!.id, "document_viewed");
  return new Response(data, {
    headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

/** Deleting a document needs the password again. Archived files are read-only. */
export async function DELETE(req: Request, { params }: P) {
  const { id, doc } = await params;
  const o = await ownFile(true, id);
  if (o.error) return o.error;
  if (o.file!.stage === "archived") return json({ error: "archived" }, 423);
  if (!UUID.test(doc)) return json({ error: "not_found" }, 404);
  const b = await readJson(req);
  if (!(await reauth(o.user.id, b?.authKey))) return json({ error: "wrong_credentials" }, 401);
  const r = await sql()`delete from documents where id = ${doc} and file_id = ${o.file!.id} returning id, blob_key`;
  if (!r.length) return json({ error: "not_found" }, 404);
  await delDocs([r[0].blob_key]);
  await audit(o.user.id, o.file!.id, "document_deleted");
  return json({ ok: true });
}
