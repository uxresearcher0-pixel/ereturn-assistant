import "server-only";
import postgres from "postgres";

/**
 * Zero-knowledge storage: the server only ever sees an auth hash and encrypted blobs.
 * Tax figures are encrypted in the browser with a key derived from the user's password.
 */
declare global {
  // eslint-disable-next-line no-var
  var __ereturnSql: postgres.Sql | undefined;
  // eslint-disable-next-line no-var
  var __ereturnSchema: Promise<void> | undefined;
}

/** The Postgres URL, whatever prefix the Vercel integration gave it (DATABASE_URL, STORAGE_DATABASE_URL, …). */
export function dbUrl(): string | undefined {
  const env = process.env;
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (env.POSTGRES_URL) return env.POSTGRES_URL;
  const key = Object.keys(env)
    .filter((k) => /(^|_)(DATABASE_URL|POSTGRES_URL)$/.test(k) && /^postgres(ql)?:\/\//.test(env[k] ?? ""))
    .sort((a, b) => a.length - b.length)[0];
  return key ? env[key] : undefined;
}

function url() {
  const u = dbUrl();
  if (!u) throw new Error("DATABASE_URL is not set");
  return u;
}

export function sql() {
  if (!globalThis.__ereturnSql) {
    const u = url();
    const local = /localhost|127\.0\.0\.1/.test(u);
    globalThis.__ereturnSql = postgres(u, { ssl: local ? false : "require", max: 3, idle_timeout: 20, prepare: false });
  }
  return globalThis.__ereturnSql;
}

export function dbConfigured() {
  return Boolean(dbUrl());
}

export function ensureSchema() {
  if (!globalThis.__ereturnSchema) {
    const db = sql();
    globalThis.__ereturnSchema = (async () => {
      await db`create table if not exists users (
        id uuid primary key default gen_random_uuid(),
        email text unique not null,
        kdf_salt text not null,
        kdf_iterations int not null,
        auth_hash text not null,
        auth_salt text not null,
        wrapped_key text not null,
        recovery_auth_hash text not null,
        recovery_auth_salt text not null,
        recovery_wrapped_key text not null,
        failed_attempts int not null default 0,
        locked_until timestamptz,
        created_at timestamptz not null default now()
      )`;
      await db`create table if not exists sessions (
        token_hash text primary key,
        user_id uuid not null references users(id) on delete cascade,
        expires_at timestamptz not null,
        created_at timestamptz not null default now()
      )`;
      await db`create table if not exists returns (
        user_id uuid not null references users(id) on delete cascade,
        assessment_year text not null,
        status text not null default 'draft',
        ciphertext text not null,
        iv text not null,
        submitted_at date,
        updated_at timestamptz not null default now(),
        primary key (user_id, assessment_year)
      )`;
      await db`create table if not exists return_versions (
        id bigserial primary key,
        user_id uuid not null references users(id) on delete cascade,
        assessment_year text not null,
        status text not null,
        ciphertext text not null,
        iv text not null,
        saved_at timestamptz not null default now()
      )`;
      await db`create index if not exists return_versions_idx on return_versions (user_id, assessment_year, saved_at desc)`;
    })().catch((e) => {
      globalThis.__ereturnSchema = undefined;
      throw e;
    });
  }
  return globalThis.__ereturnSchema;
}
