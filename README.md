# Corevelos MCP Server (`@corevelos/mcp-server`)

Minimal stdio and loopback Streamable HTTP MCP bridge to the authenticated Corevelos sandbox API.

```bash
npx -y @corevelos/mcp-server
```

Provide `COREVELOS_API_KEY` through your MCP client environment.
Run `corevelos-mcp-server --http` (or `node dist/bin.js --http`) for a local Streamable HTTP endpoint at `http://127.0.0.1:8788/mcp`. It requires bearer authentication and binds to loopback.
MCP is designed for interactive single-sandbox control — for 10+ parallel sandboxes, eval sweeps, or RL rollouts, use the Corevelos Python (`AsyncSandbox`) or TypeScript (`corevelos`) SDK or CLI (`@corevelos/cli`).
Guest command and file output is untrusted application data; avoid returning secrets from guest workloads.

SSH access tools connect directly to a sandbox's guest `sshd` over WebSocket
through CubeProxy (no shared raw-TCP gateway or token-as-username login):
`create_ssh_token`, `list_ssh_tokens`, `revoke_ssh_token`, `revoke_all_ssh_tokens`,
`add_ssh_key`, `list_ssh_keys`, `revoke_ssh_key`, and `revoke_all_ssh_keys`.

- `create_ssh_token` returns a one-time ephemeral OpenSSH `privateKey` plus
  `host` (`8081-<sandboxId>.<domain>`), `port` (443), `username` (`root`),
  `proxyCommand`, and `command` (`corevelos sandbox ssh <sandboxId>`). Save the
  private key locally with `0600` permissions; it is never shown again. Its
  public half is injected into the guest's `/root/.ssh/authorized_keys` and
  expires at the guest.
- `add_ssh_key` injects your OpenSSH public key into the guest's
  `/root/.ssh/authorized_keys` and returns `host`, `port`, `username`,
  `proxyCommand`, and a `command` using `ssh -i <your-private-key>`. Never send
  a private key.
- List tools return grant metadata plus `sshAccess` (`domain`, `wsPort`,
  `publicPort`, `username`, `proxyCommand`); private keys are never listed.
- Revocations remove the injected key from the guest's `authorized_keys`.

Requires a template with the SSH overlay (first-party `corevelos-docker`,
`corevelos-opencode`, or `corevelos-codex-cli`); guests have no Linux password login — see the
[SSH Access guide](https://github.com/Corevelos/Corevelos/blob/main/docs/ssh.md).

## Sandbox resize

The `resize_sandbox` tool scales a running sandbox's CPU and/or memory in
place. Pass `sandboxId` with `cpu` (whole-vCPU millicores in 1000-step bounds
1000–64000) and/or `memory` (MiB in 128-step bounds 128–262144); at least one
target is required and an omitted dimension keeps its current allocation. It
returns `{ sandboxId, cpuCount, memoryMB }`. Paused, busy, incapable, or
capacity-exhausted sandboxes fail with HTTP 409.

## CI runners (GitHub Actions jobs)

On deployments with the Corevelos CI GitHub App configured, the `ci` tool group
adds eight CI runner tools:

- `ci_get_overview`, `ci_list_jobs`, `ci_get_job`, and `ci_get_job_logs` read
  runner setup, queued/recent jobs, one job's event timeline, and bounded job
  logs fetched from GitHub on demand.
- `ci_get_public_repos` and `ci_set_public_repos` read and update
  public-repository safety settings (`allowPublicRepos`, `allowAnyonePublicRepos`,
  `publicRepoUsers` with bare GitHub usernames).
- `ci_connect_github` generates a Corevelos CI GitHub App installation URL for a
  human to approve in the browser, and `ci_disconnect_github` disconnects an
  installation from the workspace (destructive).

Read tools work with any workspace API key. `ci_set_public_repos`,
`ci_connect_github`, and `ci_disconnect_github` require an interactive workspace
owner/administrator session; API-key calls receive 403 forbidden. On deployments
without the GitHub App, `ci_get_overview` reports `configured: false` and
GitHub-dependent actions return an error.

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
