import { json, readJson } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { audit, MIN_RETAIN_YEARS, ownFile, retainUntil } from "@/lib/server/files";

export const runtime = "nodejs";

/** Archives a closed file: it becomes read-only and can't be deleted until the retention date. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await ownFile(true, (await params).id);
  if (o.error) return o.error;
  const f = o.file!;
  if (f.stage !== "closed") return json({ error: "not_closed" }, 409);
  const b = await readJson(req);
  const years = Number(b?.years);
  if (!Number.isInteger(years) || years < MIN_RETAIN_YEARS || years > 20) return json({ error: "invalid_years" }, 400);
  const until = retainUntil(years);
  await sql()`update files set stage = 'archived', archived_at = now(), retain_until = ${until}, updated_at = now() where id = ${f.id}`;
  await audit(o.user.id, f.id, `archived:${until}`);
  return json({ ok: true, retainUntil: until });
}
