# Changelog

## 1.1.0 (2026-12-08)

- Added `metadata`, `idleTimeoutSeconds`, and `pausedTtlSeconds` inputs on `create_sandbox` and `metadata` filtering (plus `limit` up to 200) on `list_sandboxes`.
- Projected `idleTimeoutSeconds`, `pausedTtlSeconds`, and `errorReason` in sandbox responses while continuing to withhold arbitrary metadata and credentials.
- Updated server instructions and tool descriptions to guide 10+ parallel workloads and bulk cleanup to the Corevelos SDK and CLI.
- Updated `server.json` version to `1.1.0`.

## 1.0.0 (2026-12-06)

Initial release of the 7-tool stdio and loopback Streamable HTTP MCP bridge.
