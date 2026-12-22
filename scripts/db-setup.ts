import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import type { Db } from "../src/db";
import * as schema from "../src/db/schema";
import { seed } from "../src/db/seed";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL in .env.local first");
const pool = new Pool({ connectionString: url });
const db = drizzle(pool, { schema });
await migrate(db, { migrationsFolder: "drizzle" });
await seed(db as unknown as Db);
await pool.end();
console.log("Database migrated and seeded.");
