import { createEvalUser, evalTokenInput, issueToken } from "@/lib/auth";
import { route } from "@/lib/http";

/** Required by the contract: a fresh user with this profile, and a bearer token for /mcp. */
export const POST = route(async (req) => {
  const user = await createEvalUser(evalTokenInput.parse(await req.json()));
  return { token: await issueToken(user.id) };
});
