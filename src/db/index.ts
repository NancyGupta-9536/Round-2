import { Pool } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/** Embedded Postgres for tests and for local development before DATABASE_URL is set. */
export async function createLocalDb(dataDir?: string): Promise<Db> {
  const [{ PGlite }, { drizzle }, { migrate }, { seed }] = await Promise.all([
    import("@electric-sql/pglite"), import("drizzle-orm/pglite"),
    import("drizzle-orm/pglite/migrator"), import("./seed"),
  ]);
  const local = drizzle(new PGlite(dataDir), { schema });
  await migrate(local, { migrationsFolder: "drizzle" });
  const db = local as unknown as Db;
  await seed(db);
  return db;
}

// Kept on globalThis so dev hot reloads reuse the connection.
const store = globalThis as unknown as { twiggyDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  return (store.twiggyDb ??= connect());
}

export function setDb(db: Db) {
  store.twiggyDb = Promise.resolve(db);
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) return drizzleNeon(new Pool({ connectionString: url }), { schema }) as unknown as Db;
  if (process.env.VERCEL) throw new Error("DATABASE_URL is not set");
  const { mkdirSync } = await import("node:fs");
  mkdirSync(".data", { recursive: true });
  return createLocalDb(".data/pglite");
}
