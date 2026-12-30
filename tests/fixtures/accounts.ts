import type { Browser } from "@playwright/test";
import postgres from "postgres";

/** True when the tests run against a deployed site (BASE_URL set). */
export const live = Boolean(process.env.BASE_URL);

const base = () => process.env.BASE_URL ?? "http://localhost:3000";
const realDb = () => /^postgres(ql)?:\/\//.test(process.env.DATABASE_URL ?? "");

/**
 * Deletes a test account the way a user would: sign in, then "Delete my account" with the password.
 * Tries each password in turn (a test may have changed it). If the app refuses (for example a
 * retention-locked archived file) and a real local database is configured, the account is removed
 * directly instead. Never throws: cleanup must not fail the run. Returns what happened.
 */
export async function deleteAccount(browser: Browser, email: string, passwords: string[]): Promise<"deleted" | "db" | "left"> {
  const ctx = await browser.newContext({ baseURL: base() });
  const page = await ctx.newPage();
  try {
    for (const pw of passwords) {
      await page.goto("/en/account");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password", { exact: true }).fill(pw);
      const signIn = page.waitForResponse((r) => r.url().endsWith("/api/auth/login"), { timeout: 20_000 });
      await page.getByRole("button", { name: "Sign in" }).click();
      if (!(await signIn).ok()) continue;
      // Signing in lands on the welcome page; deleting is on the account page.
      await page.waitForURL(/\/en\/home$/, { timeout: 20_000 });
      await page.goto("/en/account");
      const del = page.locator("#del-pw");
      await del.waitFor({ timeout: 20_000 });
      await del.fill(pw);
      await page.getByLabel("I understand this deletes all my tax files and can't be undone.").check();
      const res = page.waitForResponse((r) => r.url().endsWith("/api/auth/delete"), { timeout: 20_000 });
      await page.getByRole("button", { name: "Delete my account" }).click();
      if ((await res).ok()) return "deleted";
      break;
    }
  } catch {
    // fall through to the database fallback
  } finally {
    await ctx.close();
  }
  if (!live && realDb()) {
    const db = postgres(process.env.DATABASE_URL!, { max: 1 });
    try {
      await db`delete from audit_log where user_id in (select id from users where email = ${email})`;
      const r = await db`delete from users where email = ${email}`;
      if (r.count) return "db";
    } catch {
      // ignore
    } finally {
      await db.end();
    }
  }
  console.warn(`[cleanup] test account not removed: ${email}`);
  return "left";
}
