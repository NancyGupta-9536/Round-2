import { groupItemInput, setGroupItem } from "@/lib/group";
import { route } from "@/lib/http";

export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) =>
  setGroupItem((await params).id, req.headers.get("x-group-member"), groupItemInput.parse(await req.json())));
