import { isB64, json, readJson } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { ownFile, YEAR } from "@/lib/server/files";

export const runtime = "nodejs";

const KEEP_VERSIONS = 50;
type P = { params: Promise<{ id: string; year: string }> };

export async function GET(_req: Request, { params }: P) {
  const { id, year } = await params;
  const o = await ownFile(false, id);
  if (o.error) return o.error;
  if (!YEAR.test(year)) return json({ error: "invalid_year" }, 400);
  const r = (await sql()`select status, ciphertext, iv, version, updated_at from file_returns where file_id = ${id} and assessment_year = ${year}`)[0];
  if (!r) return json({ error: "not_found" }, 404);
  return json({ year, status: r.status, ciphertext: r.ciphertext, iv: r.iv, version: r.version, updatedAt: r.updated_at });
}

/**
 * Saves the encrypted return. `baseVersion` is the version this copy was based on; if another tab or
 * device saved in between, the save is refused with 409 so nothing is silently overwritten.
 * `force: true` overwrites deliberately (the user chose "keep this version").
 */
export async function PUT(req: Request, { params }: P) {
  const { id, year } = await params;
  const o = await ownFile(true, id);
  if (o.error) return o.error;
  if (!YEAR.test(year)) return json({ error: "invalid_year" }, 400);
  if (o.file!.stage === "archived") return json({ error: "archived" }, 423);
  if (o.file!.delete_requested_at) return json({ error: "pending_deletion" }, 423);
  const b = await readJson(req);
  if (!isB64(b?.ciphertext) || !isB64(b?.iv, 64)) return json({ error: "invalid_request" }, 400);
  const base = Number(b?.baseVersion ?? 0);
  const force = b?.force === true;
  const submitted = b?.status === "submitted";
  const ct = b!.ciphertext as string, iv = b!.iv as string;
  const result = await sql().begin(async (tx) => {
    const cur = (await tx`select version from file_returns where file_id = ${id} and assessment_year = ${year} for update`)[0];
    const current = cur ? (cur.version as number) : 0;
    if (!force && current !== base) return { conflict: true, version: current };
    const version = current + 1;
    await tx`insert into file_returns (file_id, assessment_year, status, ciphertext, iv, version, submitted_at, updated_at)
      values (${id}, ${year}, ${submitted ? "submitted" : "draft"}, ${ct}, ${iv}, ${version}, ${submitted ? new Date().toISOString().slice(0, 10) : null}, now())
      on conflict (file_id, assessment_year) do update set ciphertext = excluded.ciphertext, iv = excluded.iv, version = excluded.version,
        updated_at = now(), status = case when file_returns.status = 'submitted' then 'submitted' else excluded.status end,
        submitted_at = coalesce(file_returns.submitted_at, excluded.submitted_at)`;
    await tx`insert into file_return_versions (file_id, assessment_year, ciphertext, iv) values (${id}, ${year}, ${ct}, ${iv})`;
    await tx`delete from file_return_versions where id in (select id from file_return_versions where file_id = ${id} and assessment_year = ${year}
      order by saved_at desc offset ${KEEP_VERSIONS})`;
    await tx`update files set updated_at = now() where id = ${id}`;
    return { conflict: false, version };
  });
  if (result.conflict) return json({ error: "conflict", version: result.version }, 409);
  return json({ ok: true, version: result.version });
}
