import { json, readJson } from "@/lib/server/auth";
import { guard } from "@/lib/server/guard";
import { liveShare } from "@/lib/server/shares";

export const runtime = "nodejs";

/** Public: returns the encrypted draft for a live link. The token comes in the body, so it stays out of URLs and logs. */
export async function POST(req: Request) {
  const g = await guard(false);
  if (g) return g;
  const s = await liveShare((await readJson(req))?.token);
  if (!s) return json({ error: "not_found" }, 404);
  return json({ ciphertext: s.ciphertext, iv: s.iv, expiresAt: s.expires_at, decision: s.decision, decidedAt: s.decided_at });
}
