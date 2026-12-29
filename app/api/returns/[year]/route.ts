import { currentUser, isB64, json, readJson } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { guard } from "@/lib/server/guard";

export const runtime = "nodejs";

const YEAR = /^\d{4}-\d{4}$/;
const KEEP_VERSIONS = 50;
type P = { params: Promise<{ year: string }> };

export async function GET(_req: Request, { params }: P) {
  const g = await guard(false);
  if (g) return g;
  const u = await currentUser();
  if (!u) return json({ error: "unauthorized" }, 401);
  const { year } = await params;
  if (!YEAR.test(year)) return json({ error: "invalid_year" }, 400);
  const r = (await sql()`select status, ciphertext, iv, submitted_at, updated_at from returns
    where user_id = ${u.id} and assessment_year = ${year}`)[0];
  if (!r) return json({ error: "not_found" }, 404);
  return json({ year, status: r.status, ciphertext: r.ciphertext, iv: r.iv, submittedAt: r.submitted_at, updatedAt: r.updated_at });
}

/** Saves the encrypted return. Every save is also kept as a version (last 50) as a backup. */
export async function PUT(req: Request, { params }: P) {
  const g = await guard(true);
  if (g) return g;
  const u = await currentUser();
  if (!u) return json({ error: "unauthorized" }, 401);
  const { year } = await params;
  if (!YEAR.test(year)) return json({ error: "invalid_year" }, 400);
  const b = await readJson(req);
  const status = b?.status === "submitted" ? "submitted" : "draft";
  const submittedAt = typeof b?.submittedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.submittedAt) ? b.submittedAt : null;
  if (!isB64(b?.ciphertext) || !isB64(b?.iv, 64)) return json({ error: "invalid_request" }, 400);
  const ct = b!.ciphertext as string, iv = b!.iv as string;
  await sql().begin(async (tx) => {
    await tx`insert into returns (user_id, assessment_year, status, ciphertext, iv, submitted_at, updated_at)
      values (${u.id}, ${year}, ${status}, ${ct}, ${iv}, ${submittedAt}, now())
      on conflict (user_id, assessment_year) do update set
        ciphertext = excluded.ciphertext, iv = excluded.iv, updated_at = now(),
        status = case when returns.status = 'submitted' then 'submitted' else excluded.status end,
        submitted_at = coalesce(excluded.submitted_at, returns.submitted_at)`;
    await tx`insert into return_versions (user_id, assessment_year, status, ciphertext, iv)
      values (${u.id}, ${year}, ${status}, ${ct}, ${iv})`;
    await tx`delete from return_versions where id in (
      select id from return_versions where user_id = ${u.id} and assessment_year = ${year}
      order by saved_at desc offset ${KEEP_VERSIONS})`;
  });
  return json({ ok: true, savedAt: new Date().toISOString() });
}
