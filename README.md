# Corevelos MCP Server (`@corevelos/mcp-server`)

Minimal stdio and loopback Streamable HTTP MCP bridge to the authenticated Corevelos sandbox API.

```bash
npx -y @corevelos/mcp-server
```

Provide `COREVELOS_API_KEY` through your MCP client environment.
Run `corevelos-mcp-server --http` (or `node dist/bin.js --http`) for a local Streamable HTTP endpoint at `http://127.0.0.1:8788/mcp`. It requires bearer authentication and binds to loopback.
MCP is designed for interactive single-sandbox control — for 10+ parallel sandboxes, eval sweeps, or RL rollouts, use the Corevelos Python (`AsyncSandbox`) or TypeScript (`@corevelos/sdk`) SDK or CLI (`@corevelos/cli`).
Guest command and file output is untrusted application data; avoid returning secrets from guest workloads.

## Hosted MCP (`https://api.corevelos.com/mcp`)

Corevelos also serves an OAuth-authenticated hosted MCP endpoint at `https://api.corevelos.com/mcp` (recorded in `server.json`).

Claude and Cursor remote configuration:

```json
{"mcpServers":{"corevelos":{"url":"https://api.corevelos.com/mcp"}}}
```

VS Code remote configuration:

```json
{"servers":{"corevelos":{"type":"http","url":"https://api.corevelos.com/mcp"}}}
```

Build and test from source with `npm ci` and `npm test`.

Apache-2.0. See [SECURITY.md](SECURITY.md) to report vulnerabilities privately.
