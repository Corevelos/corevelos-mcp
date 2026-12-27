# Changelog

## 1.10.0 (2026-12-27)

- Added read-only `ssh_audit` tool (`GET /api/v1/sandboxes/{id}/ssh-audit`) returning the validated SSH audit snapshot; tool catalog is now 67 tools.
- Removed legacy `gateway` projection/fields from `list_ssh_tokens`/`list_ssh_keys` and updated all SSH tool descriptions and MCP instructions for direct-WS-only access: API-provided username (`root` OSS / non-root `corevelos` managed cloud with passwordless sudo and root login disabled), account `.ssh/authorized_keys`, optional per-sandbox `hostKey` pinning, revocation terminating active guest sshd sessions, and expiry only blocking new logins.
- Bundled `corevelos-ssh` Agent Skill (14 skills / 27 files); README/llms/server.json updated (server.json description shortened for the MCP registry limit).
- Bumped server/headers to `corevelos-mcp/1.10.0`.

## 1.9.1 (2026-12-26)

- `create_ssh_token` and `add_ssh_key` now surface the optional per-sandbox `hostKey` (SSH host public key returned on first grant) in their responses and tool descriptions, so MCP clients can pin it in `known_hosts`.
- Bumped server version and `x-corevelos-client` / `user-agent` headers to `corevelos-mcp/1.9.1`.


## 1.9.0 (2026-12-26)

- Added the `resize_sandbox` sandbox tool for in-place CPU and/or memory scale-up (`POST /api/v1/sandboxes/{id}/resize`), validating whole-vCPU millicores (1000–64000) and 128 MiB memory steps (128–262144), requiring at least one target, and projecting the `{ sandboxId, cpuCount, memoryMB }` response. The bridge now exposes 66 tools.
- Updated `server.json`, `serverInfo.version`, `X-Corevelos-Client`, and `User-Agent` headers to `1.9.0` (`corevelos-mcp/1.9.0`).

## 1.8.0 (2026-12-26)

- Updated the eight SSH tools for direct SSH over WebSocket to guest `sshd` through CubeProxy (no shared gateway or token-as-username login): `create_ssh_token` now returns the one-time `privateKey` plus `host`, `port`, `username`, `proxyCommand`, and `command`; `add_ssh_key` returns `proxyCommand` and `command`; list tools project optional `sshAccess` (`domain`, `wsPort`, `publicPort`, `username`, `proxyCommand`) alongside the legacy optional `gateway`. Revocations remove injected keys from the guest's `authorized_keys`.
- Updated tool descriptions, output projections, README, and bridge tests for the direct WebSocket SSH contract; existing read-only/destructive annotations were reviewed and kept (creates non-destructive, lists read-only, revocations destructive).
- Updated `server.json`, `serverInfo.version`, `X-Corevelos-Client`, and `User-Agent` headers to `1.8.0` (`corevelos-mcp/1.8.0`).

## 1.7.0 (2026-12-26)

- Added the `ci` tool group with eight CI runner tools: `ci_get_overview`, `ci_list_jobs`, `ci_get_job`, `ci_get_job_logs`, `ci_get_public_repos`, `ci_set_public_repos`, `ci_connect_github`, and `ci_disconnect_github`. Read tools work with workspace API keys; `ci_set_public_repos`, `ci_connect_github`, and `ci_disconnect_github` require an interactive workspace owner/administrator session (API keys receive 403). `ci_disconnect_github` is marked destructive.
- Updated `server.json`, `serverInfo.version`, `X-Corevelos-Client`, and `User-Agent` headers to `1.7.0` (`corevelos-mcp/1.7.0`).
- Documented CI runner tools and session requirements in the README.

## 1.6.0 (2026-12-26)

- Added eight SSH gateway tools: `create_ssh_token`, `list_ssh_tokens`, `revoke_ssh_token`, `revoke_all_ssh_tokens`, `add_ssh_key`, `list_ssh_keys`, `revoke_ssh_key`, and `revoke_all_ssh_keys`. Token plaintext is returned only by `create_ssh_token`; list tools return metadata; revocations are explicit calls.
- Updated `server.json`, `serverInfo.version`, `X-Corevelos-Client`, and `User-Agent` headers to `1.6.0` (`corevelos-mcp/1.6.0`).
- Documented SSH gateway tools and deployment requirements in the README.

## 1.5.0 (2026-12-21)

- Added 19 App Hosting & Deploy from GitHub tools (`hosting` group): `list_hosted_services`, `get_hosted_service`, `create_hosted_service`, `deploy_hosted_service`, `redeploy_hosted_service`, `list_hosted_releases`, `get_hosted_release`, `get_hosted_release_logs`, `get_hosted_build_logs`, `retry_hosted_runtime`, `rollback_hosted_release`, `cancel_hosted_release`, `set_hosted_service_source`, `delete_hosted_service_source`, `list_github_installations`, `list_github_repositories`, `list_github_branches`, `inspect_public_github_repo`, and `suggest_github_port` (with typed GitHub source schemas; keeps OAuth callback and long-blocking waits out of MCP).
- Updated bundled Agent Skills to all 13 canonical skills (26 files), adding `corevelos-desktop`, `corevelos-byoc`, and `corevelos-hosting/references/github-deploy-workflow.md`.
- Bumped default `X-Corevelos-Client` / `User-Agent` header and `serverInfo.version` to `1.5.0`.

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
