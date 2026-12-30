import "server-only";
import { randomUUID } from "node:crypto";
import { del, get, put } from "@vercel/blob";
import { sql } from "./db";

/** Encrypted documents go to a private Vercel Blob store when one is connected; otherwise into Postgres. */
export const blobEnabled = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

export async function putDoc(fileId: string, body: Buffer) {
  const r = await put(`docs/${fileId}/${randomUUID()}.bin`, body, { access: "private", addRandomSuffix: false, contentType: "application/octet-stream" });
  return r.pathname;
}

export async function readDoc(key: string): Promise<ReadableStream<Uint8Array> | null> {
  const r = await get(key, { access: "private", useCache: false });
  return r?.stream ?? null;
}

/** Deletes blobs; a failure is logged, never shown to the user (the rows are already gone). */
export async function delDocs(keys: (string | null | undefined)[]) {
  const k = keys.filter((x): x is string => Boolean(x));
  if (!k.length || !blobEnabled()) return;
  try {
    for (let i = 0; i < k.length; i += 100) await del(k.slice(i, i + 100));
  } catch (e) {
    console.error("blob delete failed", (e as Error).message);
  }
}

/** Blob keys of every document in the given files, read before the files are deleted (rows cascade). */
export async function docKeysOf(where: { fileIds?: string[]; userId?: string }) {
  const db = sql();
  if (where.userId) return (await db`select d.blob_key from documents d join files f on f.id = d.file_id where f.user_id = ${where.userId} and d.blob_key is not null`).map((r) => r.blob_key as string);
  if (!where.fileIds?.length) return [];
  return (await db`select blob_key from documents where file_id = any(${where.fileIds}) and blob_key is not null`).map((r) => r.blob_key as string);
}
