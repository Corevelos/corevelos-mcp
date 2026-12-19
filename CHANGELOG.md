# Changelog

## 1.4.0 (2026-12-19)

- Added the `byoc` tool group with 13 Self-Serve BYOC Nodes tools (`byoc_summary`, `byoc_pricing_preview`, `byoc_list_nodes`, `byoc_get_node`, `byoc_list_invoices`, `byoc_list_sandboxes`, `byoc_create_sandbox`, `byoc_run_command`, `byoc_read_file`, `byoc_write_file`, `byoc_pause_sandbox`, `byoc_resume_sandbox`, `byoc_kill_sandbox`).
- Updated `server.json`, MCP `serverInfo.version`, `X-Corevelos-Client`, and `User-Agent` headers to `1.4.0` (`corevelos-mcp/1.4.0`).

## 1.3.1 (2026-12-16)

- Send `X-Corevelos-Client: corevelos-mcp/1.3.1` and `User-Agent` headers on all outbound Corevelos API calls.
- Updated `server.json` and MCP `serverInfo.version` to `1.3.1`.

## 1.3.0 (2026-12-14)

- Added the `databases` tool group for Managed PostgreSQL 17 (`list_databases`, `get_database`, `create_database`, `pause_database`, `resume_database`, `list_database_tables`, `run_database_sql`, `delete_database`) with automatic plaintext password/URI scrubbing.
- Added unlimited lifetime (`timeoutSeconds: -1`) and `backend` (`xfs`/`s3`/`jfs`/`cubestor`) input support on `create_sandbox`.
- Updated bundled `SEP-2640` Agent Skills to all 11 canonical Corevelos skills (23 files, including `corevelos-databases`).
- Updated `server.json` version to `1.3.0`.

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
