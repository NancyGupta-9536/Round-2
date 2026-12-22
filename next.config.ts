import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  // The contract asks for the MCP endpoint at /mcp and the token endpoint at /api/eval/token.
  poweredByHeader: false,
};

export default config;
