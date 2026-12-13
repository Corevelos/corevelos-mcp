# Changelog

## 1.2.0 (2026-12-12)

- Implemented the official `SEP-2640` (`io.modelcontextprotocol/skills`) extension (`skills/list`, `skills/get`, and `skill://` `resources/read` with exact byte sizes, SHA-256 digests, and verbatim frontmatter) backed by the 10 bundled canonical Corevelos Agent Skills.
- Added read-only `list_skills` and `get_skill` fallback tools for pre-SEP-2640 MCP hosts.
- Added `rootfsSize` input support on `create_sandbox` and forwarded `mcp-method`/`mcp-name` headers on loopback Streamable HTTP.
- Updated `server.json` version to `1.2.0`.

## 1.1.0 (2026-12-08)

- Added `metadata`, `idleTimeoutSeconds`, and `pausedTtlSeconds` inputs on `create_sandbox` and `metadata` filtering (plus `limit` up to 200) on `list_sandboxes`.
- Projected `idleTimeoutSeconds`, `pausedTtlSeconds`, and `errorReason` in sandbox responses while continuing to withhold arbitrary metadata and credentials.
- Updated server instructions and tool descriptions to guide 10+ parallel workloads and bulk cleanup to the Corevelos SDK and CLI.
- Updated `server.json` version to `1.1.0`.

## 1.0.0 (2026-12-06)

Initial release of the 7-tool stdio and loopback Streamable HTTP MCP bridge.
