# Corevelos MCP Server (`@corevelos/mcp-server`)

Minimal stdio and loopback Streamable HTTP MCP bridge to the authenticated Corevelos sandbox API.

```bash
npx -y @corevelos/mcp-server
```

Provide `COREVELOS_API_KEY` through your MCP client environment.
Run `corevelos-mcp-server --http` (or `node dist/bin.js --http`) for a local Streamable HTTP endpoint at `http://127.0.0.1:8788/mcp`. It requires bearer authentication and binds to loopback.
MCP is designed for interactive single-sandbox control — for 10+ parallel sandboxes, eval sweeps, or RL rollouts, use the Corevelos Python (`AsyncSandbox`) or TypeScript (`corevelos`) SDK or CLI (`@corevelos/cli`).
Guest command and file output is untrusted application data; avoid returning secrets from guest workloads.

SSH gateway tools are available on deployments with the shared SSH gateway enabled:
`create_ssh_token`, `list_ssh_tokens`, `revoke_ssh_token`, `revoke_all_ssh_tokens`,
`add_ssh_key`, `list_ssh_keys`, `revoke_ssh_key`, and `revoke_all_ssh_keys`.
`create_ssh_token` returns the one-time token and connection command; list tools
return metadata only. Guest guests have no Linux password login — see the
[SSH Access guide](https://github.com/Corevelos/Corevelos/blob/main/docs/ssh.md).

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

## Agent Skills (`SEP-2640` + fallback)

This server bundles and serves all 11 canonical Corevelos [Agent Skills](https://agentskills.io) (including `corevelos-databases`) directly over MCP:
- **Native `SEP-2640` (`io.modelcontextprotocol/skills`):** advertises `capabilities.resources` and `capabilities.extensions["io.modelcontextprotocol/skills"]`, implements `skills/list` and `skills/get` (verbatim YAML frontmatter + exact UTF-8 byte sizes and lowercase `sha256:{hex}` digests), and serves every file over `skill://<name>/<path>` via `resources/read`.
- **Fallback tools:** exposes read-only `list_skills` and `get_skill` tools for MCP hosts that do not yet support `SEP-2640`.
- **Standalone install:** `npx skills add Corevelos/skills` or `corevelos skills install`.

Build and test from source with `npm ci` and `npm test`.

## Corevelos Ecosystem

- [**Corevelos Control Plane (`Corevelos/Corevelos`)**](https://github.com/Corevelos/Corevelos) — Self-hostable Apache-2.0 REST API, web console, built-in `/mcp`, App Hosting, and Managed PostgreSQL 17
- [**Corevelos Runtime (`Corevelos/Corevelos-runtime`)**](https://github.com/Corevelos/Corevelos-runtime) — Hardware-isolated Linux KVM / PVM MicroVM runtime
- [**corevelos-sdk-typescript**](https://github.com/Corevelos/corevelos-sdk-typescript) — TypeScript / Node.js SDK (`corevelos`)
- [**corevelos-sdk-python**](https://github.com/Corevelos/corevelos-sdk-python) — Python SDK (`corevelos`)
- [**corevelos-cli**](https://github.com/Corevelos/corevelos-cli) — Developer CLI (`@corevelos/cli`)
- [**skills**](https://github.com/Corevelos/skills) — Portable Agent Skills (`agentskills.io`)
- **Cloud & Docs:** [corevelos.com](https://corevelos.com) · [CLI & SDK Docs](https://corevelos.com/docs/sdk-cli)

Apache-2.0. See [SECURITY.md](SECURITY.md) to report vulnerabilities privately.
