import { groupView } from "@/lib/group";
import { route } from "@/lib/http";

export const GET = route(async (req, { params }: { params: Promise<{ id: string }> }) =>
  groupView((await params).id, req.headers.get("x-group-member")));
