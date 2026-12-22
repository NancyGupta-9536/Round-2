import { ZodError, z } from "zod";
import { SESSION_COOKIE, SESSION_DAYS } from "./auth";
import { AppError } from "./errors";

/** Wraps a route handler: expected refusals become typed JSON errors, bugs become an opaque 500. */
export function route<A extends unknown[]>(handler: (req: Request, ...args: A) => Promise<unknown>) {
  return async (req: Request, ...args: A) => {
    try {
      const result = await handler(req, ...args);
      return result instanceof Response ? result : Response.json(result);
    } catch (e) {
      if (e instanceof AppError) return Response.json({ error: { code: e.code, message: e.message } }, { status: e.status });
      if (e instanceof ZodError || e instanceof SyntaxError) {
        const message = e instanceof ZodError ? z.prettifyError(e) : "Body must be valid JSON.";
        return Response.json({ error: { code: "INVALID_INPUT", message } }, { status: 400 });
      }
      console.error(e);
      return Response.json({ error: { code: "INTERNAL", message: "Something went wrong." } }, { status: 500 });
    }
  };
}

export function withSession(body: unknown, token: string | null) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const age = token ? SESSION_DAYS * 86_400 : 0;
  return Response.json(body, {
    headers: { "Set-Cookie": `${SESSION_COOKIE}=${token ?? ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure}` },
  });
}
