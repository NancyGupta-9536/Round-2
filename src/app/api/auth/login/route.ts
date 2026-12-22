import { issueToken, login, loginInput, publicProfile } from "@/lib/auth";
import { route, withSession } from "@/lib/http";

export const POST = route(async (req) => {
  const user = await login(loginInput.parse(await req.json()));
  return withSession({ user: publicProfile(user) }, await issueToken(user.id));
});
