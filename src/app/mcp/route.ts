import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { tokenFrom, userFromToken } from "@/lib/auth";
import { createMcpServer } from "@/lib/mcp";

/** Streamable HTTP, stateless: each POST carries its own token, so any serverless instance can answer it. */
export async function POST(req: Request) {
  // Header only: accepting the browser cookie here would open /mcp to cross-site requests.
  const user = req.headers.has("authorization") ? await userFromToken(tokenFrom(req)) : null;
  if (!user) {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Missing or invalid bearer token." } },
      { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="twiggy"' } },
    );
  }
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await createMcpServer(user).connect(transport);
  return transport.handleRequest(req);
}

const notAllowed = () => new Response(null, { status: 405, headers: { Allow: "POST" } });
export { notAllowed as GET, notAllowed as DELETE };
