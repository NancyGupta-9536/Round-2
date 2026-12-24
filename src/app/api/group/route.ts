import { requireUser } from "@/lib/auth";
import { hostGroup, startGroup, stopGroup } from "@/lib/group";
import { route } from "@/lib/http";

export const GET = route(async (req) => hostGroup(await requireUser(req)));
export const POST = route(async (req) => startGroup(await requireUser(req)));
export const DELETE = route(async (req) => stopGroup(await requireUser(req)));
