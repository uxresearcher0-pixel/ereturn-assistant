import { endSession, json } from "@/lib/server/auth";
import { guard } from "@/lib/server/guard";

export const runtime = "nodejs";

export async function POST() {
  const g = await guard(true);
  if (g) return g;
  await endSession();
  return json({ ok: true });
}
