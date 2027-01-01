/**
 * The real migrations in PGlite (Postgres in WASM), on top of a small stand-in for what Supabase
 * provides: the anon / authenticated / service_role roles, auth.users with auth.uid() read from
 * `request.jwt.claim.sub`, and the storage tables the core migration touches. Tests act as a
 * signed-in user with `as(user, sql)`, so RLS and grants apply as they do through PostgREST.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { pageinspect } from '@electric-sql/pglite/contrib/pageinspect';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const MIGRATIONS = fileURLToPath(new URL('../../supabase/migrations/', import.meta.url));

const SUPABASE = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema extensions;
grant usage on schema extensions to public;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  email_confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  last_sign_in_at timestamptz,
  raw_user_meta_data jsonb
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
`;

export const migrations = () =>
  readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => ({ file: f, sql: readFileSync(MIGRATIONS + f, 'utf8') }));

export async function migratedDb() {
  const db = await PGlite.create({ extensions: { pgcrypto, pageinspect } });
  await db.exec(SUPABASE);
  await db.exec(`create extension pageinspect`);
  for (const m of migrations()) {
    try {
      await db.exec(m.sql);
    } catch (err) {
      throw new Error(`${m.file}: ${(err as Error).message}`);
    }
  }
  return db;
}

export type Db = Awaited<ReturnType<typeof migratedDb>>;
type Tx = Transaction;

/** A user in auth.users with a confirmed email (magic-link sign-in confirms it). */
export async function addUser(db: Db, email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  return rows[0]!.id;
}

/** Runs `fn` as the signed-in user (role authenticated, auth.uid() = user) in a transaction. */
export async function as<T>(db: Db, user: string | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? '']);
    await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
    return fn(tx);
  });
}

/** Runs `fn` as service_role (the edge functions). */
export async function asService<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role service_role`);
    return fn(tx);
  });
}

/** The error a statement raises (code and message), or null. */
export async function failure(run: () => Promise<unknown>): Promise<{ code?: string; message: string } | null> {
  try {
    await run();
    return null;
  } catch (err) {
    return { code: (err as { code?: string }).code, message: (err as Error).message };
  }
}

/** A project owned by `user`, created through create_app as that user. */
export async function createApp(db: Db, user: string, slug: string) {
  return as(db, user, async (tx) => (await tx.query<{ id: string; account_id: string }>(`select id, account_id from ops.create_app($1, $2)`, [slug, slug])).rows[0]!);
}
