import { issueToken, publicProfile, signup, signupInput } from "@/lib/auth";
import { route, withSession } from "@/lib/http";

export const POST = route(async (req) => {
  const user = await signup(signupInput.parse(await req.json()));
  return withSession({ user: publicProfile(user) }, await issueToken(user.id));
});
