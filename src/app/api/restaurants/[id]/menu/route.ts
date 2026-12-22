import { requireUser } from "@/lib/auth";
import { getMenu } from "@/lib/commerce";
import { route } from "@/lib/http";

export const GET = route(async (req, { params }: { params: Promise<{ id: string }> }) =>
  getMenu(await requireUser(req), (await params).id));
