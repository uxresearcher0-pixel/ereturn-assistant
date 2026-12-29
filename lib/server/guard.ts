import "server-only";
import { dbConfigured, ensureSchema } from "./db";
import { json, sameOrigin } from "./auth";

/** Shared preamble for API routes: DB configured, schema ready, and same-origin for writes. */
export async function guard(write: boolean) {
  if (!dbConfigured()) return json({ error: "storage_unavailable" }, 503);
  if (write && !(await sameOrigin())) return json({ error: "bad_origin" }, 403);
  await ensureSchema();
  return null;
}
