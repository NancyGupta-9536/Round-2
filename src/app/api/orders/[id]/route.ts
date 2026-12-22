import { requireUser } from "@/lib/auth";
import { trackOrder } from "@/lib/commerce";
import { route } from "@/lib/http";

export const GET = route(async (req, { params }: { params: Promise<{ id: string }> }) =>
  trackOrder(await requireUser(req), (await params).id));
