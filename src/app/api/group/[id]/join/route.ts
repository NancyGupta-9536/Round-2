import { joinGroup, joinInput } from "@/lib/group";
import { route } from "@/lib/http";

export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) =>
  joinGroup((await params).id, joinInput.parse(await req.json())));
