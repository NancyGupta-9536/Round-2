import { profileInput, publicProfile, requireUser, updateProfile } from "@/lib/auth";
import { route } from "@/lib/http";

export const GET = route(async (req) => ({ user: publicProfile(await requireUser(req)) }));

export const PUT = route(async (req) => {
  const user = await requireUser(req);
  return { user: publicProfile(await updateProfile(user.id, profileInput.parse(await req.json()))) };
});
