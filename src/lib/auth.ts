import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { eq } from "drizzle-orm";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { getDb } from "@/db";
import { users, type User } from "@/db/schema";
import { AppError } from "./errors";
import { CITIES, CITY_NAMES, type City } from "./geo";
import { DIETS, normalizeAllergens } from "./guardrails";

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const SESSION_COOKIE = "twiggy_session";
export const SESSION_DAYS = 30;

const city = z.preprocess(
  (v) => (typeof v === "string" ? CITY_NAMES.find((c) => c.toLowerCase() === v.trim().toLowerCase()) ?? v : v),
  z.enum(CITY_NAMES),
);
const allergens = z.array(z.string().max(40)).max(20);

export const profileInput = z.object({
  diet: z.enum(DIETS),
  allergens: allergens.default([]),
  city,
  address: z.string().trim().min(3).max(200),
  budget: z.number().int().positive().max(100_000).nullish(),
});
export const signupInput = profileInput.extend({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8).max(200),
});
export const loginInput = z.object({ email: z.string().trim().toLowerCase(), password: z.string().max(200) });
export const evalTokenInput = z.object({
  diet: z.enum(DIETS).default("nonveg"),
  allergens: allergens.default([]),
  city: city.default("Bengaluru"),
  budget: z.number().positive().transform(Math.floor).nullish(),
});

function secret() {
  const value = process.env.AUTH_SECRET;
  if (!value || value.length < 32) throw new Error("AUTH_SECRET must be set to at least 32 characters");
  return new TextEncoder().encode(value);
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await scryptAsync(password, salt, 64)).toString("hex")}`;
}

async function passwordMatches(password: string, stored: string) {
  const [salt, hash] = stored.split(":").map((p) => Buffer.from(p, "hex"));
  return timingSafeEqual(await scryptAsync(password, salt, 64), hash);
}

export const issueToken = (userId: string) =>
  new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(userId)
    .setIssuedAt().setExpirationTime(`${SESSION_DAYS}d`).sign(secret());

const located = (p: z.infer<typeof profileInput>) => ({
  diet: p.diet, allergens: normalizeAllergens(p.allergens), city: p.city, address: p.address,
  budget: p.budget ?? null, ...CITIES[p.city as City],
});

export async function signup(input: z.infer<typeof signupInput>) {
  const db = await getDb();
  const [user] = await db.insert(users)
    .values({ email: input.email, passwordHash: await hashPassword(input.password), ...located(input) })
    .onConflictDoNothing().returning();
  if (!user) throw new AppError("EMAIL_TAKEN", "An account with this email already exists.");
  return user;
}

export async function login(input: z.infer<typeof loginInput>) {
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.email, input.email));
  // Hash even when the user is missing so timing does not reveal which emails exist.
  const stored = user?.passwordHash ?? `${"00".repeat(16)}:${"00".repeat(64)}`;
  if (!(await passwordMatches(input.password, stored)) || !user?.passwordHash) {
    throw new AppError("UNAUTHORIZED", "Wrong email or password.");
  }
  return user;
}

export async function createEvalUser(input: z.infer<typeof evalTokenInput>) {
  const db = await getDb();
  const [user] = await db.insert(users).values({
    email: `eval-${randomBytes(12).toString("hex")}@eval.invalid`,
    ...located({ ...input, address: `Central ${input.city}` }),
  }).returning();
  return user;
}

export async function updateProfile(userId: string, input: z.infer<typeof profileInput>) {
  const db = await getDb();
  const [user] = await db.update(users).set(located(input)).where(eq(users.id, userId)).returning();
  return user;
}

export async function userFromToken(token: string | undefined): Promise<User | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    const db = await getDb();
    const [user] = await db.select().from(users).where(eq(users.id, payload.sub!));
    return user ?? null;
  } catch (e) {
    if (e instanceof Error && "code" in e && String(e.code).startsWith("ERR_J")) return null;
    throw e;
  }
}

/** Bearer token (MCP clients, tests) or the httpOnly session cookie (web app). */
export function tokenFrom(req: Request) {
  const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (bearer) return bearer;
  return req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`))?.[1];
}

export async function requireUser(req: Request) {
  const user = await userFromToken(tokenFrom(req));
  if (!user) throw new AppError("UNAUTHORIZED", "Please log in.");
  return user;
}

export const publicProfile = (u: User) => ({
  email: u.email, diet: u.diet, allergens: u.allergens, city: u.city, address: u.address, budget: u.budget,
});
