import { route, withSession } from "@/lib/http";

export const POST = route(async () => withSession({ ok: true }, null));
