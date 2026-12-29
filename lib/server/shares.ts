import { createHash } from "node:crypto";
import { sql } from "./db";

export const SHARE_DAYS = 14;
export const hashToken = (t: string) => createHash("sha256").update(t).digest("base64url");

/** A link that is live: not revoked, not expired, and its file isn't archived or pending deletion. */
export async function liveShare(token: unknown) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const r = await sql()`select s.*, f.user_id, f.stage from shares s join files f on f.id = s.file_id
    where s.token_hash = ${hashToken(token)} and s.revoked_at is null and s.expires_at > now()
      and f.delete_requested_at is null and f.stage <> 'archived'`;
  return r[0] ?? null;
}
