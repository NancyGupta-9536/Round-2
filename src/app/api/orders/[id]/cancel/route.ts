import { requireUser } from "@/lib/auth";
import { cancelOrder } from "@/lib/commerce";
import { route } from "@/lib/http";

export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) =>
  cancelOrder(await requireUser(req), (await params).id));
