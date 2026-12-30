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
      // Tax files: one per taxpayer. The profile (name, TIN, …) is encrypted in the browser; the server
      // sees only the stage and dates it needs to enforce the archive lock and deletion rules.
      await db`create table if not exists files (
        id uuid primary key default gen_random_uuid(),
        user_id uuid not null references users(id) on delete cascade,
        ciphertext text not null,
        iv text not null,
        tin_tag text,
        stage text not null default 'draft',
        archived_at timestamptz,
        retain_until date,
        delete_requested_at timestamptz,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )`;
      await db`create unique index if not exists files_tin_idx on files (user_id, tin_tag) where tin_tag is not null`;
      await db`create index if not exists files_user_idx on files (user_id, updated_at desc)`;
      await db`create table if not exists file_returns (
        file_id uuid not null references files(id) on delete cascade,
        assessment_year text not null,
        status text not null default 'draft',
        ciphertext text not null,
        iv text not null,
        version int not null default 1,
        submitted_at date,
        updated_at timestamptz not null default now(),
        primary key (file_id, assessment_year)
      )`;
      await db`create table if not exists file_return_versions (
        id bigserial primary key,
        file_id uuid not null references files(id) on delete cascade,
        assessment_year text not null,
        ciphertext text not null,
        iv text not null,
        saved_at timestamptz not null default now()
      )`;
      await db`create index if not exists file_return_versions_idx on file_return_versions (file_id, assessment_year, saved_at desc)`;
      // Documents: name, type and category are encrypted (meta); the body is AES-GCM ciphertext. The server sees size and date only.
      await db`create table if not exists documents (
        id uuid primary key default gen_random_uuid(),
        file_id uuid not null references files(id) on delete cascade,
        meta_ct text not null,
        meta_iv text not null,
        body bytea not null,
        size int not null,
        created_at timestamptz not null default now()
      )`;
      await db`create index if not exists documents_file_idx on documents (file_id, created_at desc)`;
      // Newer documents live in a private Vercel Blob store (blob_key); older ones keep their bytes in body.
      await db`alter table documents add column if not exists blob_key text`;
      await db`alter table documents alter column body drop not null`;
      // Client approval links. The draft snapshot is encrypted with a random share key that only lives in the link's
      // #fragment (never sent to the server); the owner keeps a copy of that key wrapped with their data key.
      await db`create table if not exists shares (
        id uuid primary key default gen_random_uuid(),
        file_id uuid not null references files(id) on delete cascade,
        token_hash text not null unique,
        ciphertext text not null,
        iv text not null,
        key_ct text not null,
        key_iv text not null,
        created_at timestamptz not null default now(),
        expires_at timestamptz not null,
        revoked_at timestamptz,
        decision text,
        note_ct text,
        note_iv text,
        decided_at timestamptz
      )`;
      await db`create index if not exists shares_file_idx on shares (file_id, created_at desc)`;
      await db`create table if not exists audit_log (
        id bigserial primary key,
        user_id uuid not null,
        file_id uuid,
        action text not null,
        at timestamptz not null default now()
      )`;
    })().catch((e) => {
      globalThis.__ereturnSchema = undefined;
      throw e;
    });
  }
  return globalThis.__ereturnSchema;
}
