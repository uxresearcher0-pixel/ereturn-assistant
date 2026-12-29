import { currentUser, json } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { guard } from "@/lib/server/guard";

export const runtime = "nodejs";

/** Lists the signed-in user's returns by assessment year (metadata only). */
export async function GET() {
  const g = await guard(false);
  if (g) return g;
  const u = await currentUser();
  if (!u) return json({ error: "unauthorized" }, 401);
  const rows = await sql()`select r.assessment_year, r.status, r.submitted_at, r.updated_at,
      (select count(*)::int from return_versions v where v.user_id = r.user_id and v.assessment_year = r.assessment_year) as versions
    from returns r where r.user_id = ${u.id} order by r.assessment_year desc`;
  return json({
    returns: rows.map((r) => ({ year: r.assessment_year, status: r.status, submittedAt: r.submitted_at, updatedAt: r.updated_at, versions: r.versions })),
  });
}
