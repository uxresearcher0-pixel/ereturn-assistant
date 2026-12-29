import "server-only";
import { currentUser, json, verifyAuth } from "./auth";
import { sql } from "./db";
import { guard } from "./guard";

export const STAGES = ["draft", "ready", "approved", "filed", "closed", "archived"] as const;
export type Stage = (typeof STAGES)[number];
export const MIN_RETAIN_YEARS = 2;
export const UNDO_DAYS = 30;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const YEAR = /^\d{4}-\d{4}$/;

/** Bangladesh fiscal year ends 30 June: keep until 30 June, `years` fiscal years after this one ends. */
export function retainUntil(years: number, now = new Date()) {
  const fyEndYear = now.getUTCMonth() >= 6 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
  return `${fyEndYear + years}-06-30`;
}

/** Guard + signed-in user + (optionally) a file the user owns. Returns a Response on failure. */
export async function ownFile(write: boolean, fileId?: string) {
  const g = await guard(write);
  if (g) return { error: g };
  const u = await currentUser();
  if (!u) return { error: json({ error: "unauthorized" }, 401) };
  if (fileId === undefined) return { user: u };
  if (!UUID.test(fileId)) return { error: json({ error: "not_found" }, 404) };
  const f = (await sql()`select id, stage, tin_tag, retain_until, delete_requested_at from files where id = ${fileId} and user_id = ${u.id}`)[0];
  if (!f) return { error: json({ error: "not_found" }, 404) };
  return { user: u, file: f as { id: string; stage: Stage; tin_tag: string | null; retain_until: Date | null; delete_requested_at: Date | null } };
}

/** Re-authentication for destructive actions: the client re-derives its auth key from the password. */
export async function reauth(userId: string, authKey: unknown) {
  if (typeof authKey !== "string" || authKey.length > 2000) return false;
  const u = (await sql()`select auth_hash, auth_salt from users where id = ${userId}`)[0];
  return Boolean(u && verifyAuth(authKey, u.auth_hash, u.auth_salt));
}

export function isLocked(retain: Date | string | null) {
  if (!retain) return false;
  return new Date(retain).getTime() >= new Date(new Date().toISOString().slice(0, 10)).getTime();
}

export async function audit(userId: string, fileId: string | null, action: string) {
  await sql()`insert into audit_log (user_id, file_id, action) values (${userId}, ${fileId}, ${action})`;
}
