import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { z } from 'zod'
import { startLoopbackHttp } from '../dist/http.js'

const SkillResourceSchema = z.object({
  uri: z.string(),
  digest: z.string(),
  size: z.number().int().nonnegative(),
})

const SkillManifestSchema = z.object({
  uri: z.string(),
  frontmatter: z.record(z.string(), z.unknown()),
  resources: z.array(SkillResourceSchema),
})

const SkillsListResultSchema = z.object({
  resultType: z.literal('complete').optional(),
  skills: z.array(SkillManifestSchema),
  ttlMs: z.number().int().positive(),
  cacheScope: z.enum(['public', 'private']),
})

const SkillsGetResultSchema = z.object({
  resultType: z.literal('complete').optional(),
  skill: SkillManifestSchema,
  ttlMs: z.number().int().positive(),
  cacheScope: z.enum(['public', 'private']),
})

test('stdio calls only the mock API, withholds credentials, and serves SEP-2640 skills + fallbacks', async () => {
  const sshSandboxId = 'sbx_ssh_1'
  const sshLegacyToken = 'ssh_tok_legacy_one_time_secret'
  const sshPrivateKey = '-----BEGIN OPENSSH PRIVATE KEY-----\nZmFrZS1tY3AtdGVzdC1rZXk=\n-----END OPENSSH PRIVATE KEY-----\n'
  const sshProxyCommand = `corevelos sandbox ssh-proxy ${sshSandboxId}`
  const sshHost = `8081-${sshSandboxId}.ssh.corevelos.com`
  const sshAccess = {
    domain: 'ssh.corevelos.com', wsPort: 8081, publicPort: 443,
    username: 'root', proxyCommand: sshProxyCommand,
  }
  const sshPublicKey = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDummyKeyForMcpTestOnly000000000000000000'
  const sshTokenRecord = {
    id: 'tok_1', sandboxId: sshSandboxId, label: 'laptop',
    createdAt: '2026-01-01T00:00:00.000Z', expiresAt: '2026-01-01T00:02:00.000Z',
    revokedAt: null, lastUsedAt: null, active: true,
  }
  const sshKeyRecord = {
    id: 'key_1', sandboxId: sshSandboxId, label: 'laptop',
    fingerprint: 'SHA256:fixture-fingerprint',
    createdAt: '2026-01-01T00:00:00.000Z', expiresAt: null, revokedAt: null, lastUsedAt: null, active: true,
  }
  const sshAuditBadSandboxId = 'sbx_ssh_bad_audit'
  const sshAuditSnapshot = {
    sandboxId: sshSandboxId,
    username: 'corevelos',
    activeSessions: 2,
    accepted: 3,
    failed: 1,
    logAvailable: true,
    recent: [
      {
        event: 'accepted', user: 'corevelos', fingerprint: 'SHA256:fixture-fingerprint',
        source: '127.0.0.1', reason: 'publickey', secretEventField: 'never-expose-audit-event',
      },
      {
        event: 'failed', user: 'root', fingerprint: null,
        source: '127.0.0.1', reason: 'invalid-user',
      },
    ],
    alert: { threshold: 5, triggered: false, internalAlert: 'never-expose-audit-alert' },
    checkedAt: '2026-01-01T00:03:00.000Z',
    internalSecret: 'never-expose-audit',
    authorization: 'Bearer dummy-token',
  }
  const ciJobId = '9123456789012345678'
  const ciJob = {
    jobId: ciJobId, installationId: 4201, accountLogin: 'acme-org', repository: 'acme/private-api',
    repositoryPrivate: true, runId: '8001', runAttempt: 1, workflowName: 'CI', jobName: 'test',
    headBranch: 'main', headSha: 'a'.repeat(40), htmlUrl: 'https://github.com/acme/private-api/actions/runs/8001',
    labels: ['corevelos-small'], size: 'small', snapshotRef: null, debug: false, status: 'succeeded',
    conclusion: 'success', reasonCode: null, reason: null, runnerName: 'corevelos-ci-1', templateRef: 'corevelos-ci-base',
    sandboxId: 'sbx_ci_1', queuedAt: '2026-12-26T00:00:00.000Z', provisioningAt: '2026-12-26T00:00:01.000Z',
    startedAt: '2026-12-26T00:00:20.000Z', completedAt: '2026-12-26T00:01:00.000Z', debugUntil: null,
    cleanupAt: '2026-12-26T00:01:01.000Z', createdAt: '2026-12-26T00:00:00.000Z', updatedAt: '2026-12-26T00:01:01.000Z',
    waitMs: 1000, durationMs: 59000, authorization: 'Bearer dummy-token', token: 'never-expose-ci-token',
  }
  const ciEvent = {
    id: 1, type: 'queued', fromState: null, toState: 'queued', reasonCode: null, message: null,
    createdAt: '2026-12-26T00:00:00.000Z', secret: 'never-expose-event',
  }
  const ciSettings = {
    allowPublicRepos: true, allowAnyonePublicRepos: false, publicRepoUsers: ['alice'],
    updatedAt: '2026-12-26T00:00:00.000Z', internalNote: 'never-expose-settings',
  }
  const ciQueries = []
  const ciSetBodies = []
  const resizeRequests = []
  const mock = createServer(async (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer dummy-token')
    assert.equal(req.headers['x-corevelos-client'], 'corevelos-mcp/1.10.0')
    assert.equal(req.headers['user-agent'], 'corevelos-mcp/1.10.0')
    const chunks = []
    for await (const c of req) chunks.push(c)
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null
    if (req.url === '/api/v1/byoc/summary' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        subjectId: 'org_1', enabled: true, eligibility: { eligible: true },
        counts: { totalNodes: 1, onlineNodes: 1 }, currentMonthInvoice: { netMicros: 0 },
      }))
      return
    }
    if (req.url?.startsWith('/api/v1/byoc/pricing') && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        classification: { band: 'xs', monthlyMicros: 5_000_000 }, proratedMicros: 5_000_000,
      }))
      return
    }
    if (req.url === '/api/v1/byoc/nodes' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        items: [{ id: 'node_1', name: 'hetzner-1', status: 'online', secretInternal: 'never-expose' }],
      }))
      return
    }
    if (req.url === '/api/v1/byoc/sandboxes' && req.method === 'POST') {
      res.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify({
        sandboxId: 'sbx_byoc_1', nodeId: body?.nodeId ?? 'node_1', state: 'running',
      }))
      return
    }
    if (req.url === '/api/v1/byoc/sandboxes/sbx_byoc_1/commands/run' && req.method === 'POST') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        exitCode: 0, stdout: `byoc:${body.command}\n`, stderr: '', durationMs: 3,
      }))
      return
    }
    if (req.url === '/api/v1/byoc/sandboxes/sbx_byoc_1' && req.method === 'DELETE') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        sandboxId: 'sbx_byoc_1', killed: true,
      }))
      return
    }
    if (req.url === '/api/v1/databases' && req.method === 'POST') {
      res.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify({
        id: 'db_1234567890', name: 'demo', state: 'running',
        connection: {
          host: 'demo.db.corevelos.com',
          password: 'super-secret-db-password',
          directUri: 'postgresql://corevelos_admin:super-secret-db-password@demo.db.corevelos.com:5432/app',
          directUriMasked: 'postgresql://corevelos_admin:********@demo.db.corevelos.com:5432/app',
        },
      }))
      return
    }
    if (req.url === '/api/v1/databases/db_1234567890/studio/query' && req.method === 'POST') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        command: 'SELECT', columns: [{ name: 'ok', dataTypeId: 23 }], rows: [{ ok: 1 }],
        rowCount: 1, truncated: false, durationMs: 1,
      }))
      return
    }
    if (req.url === '/api/v1/hosting/github/port-suggestion' && req.method === 'POST') {
      assert.equal(body?.source?.kind, 'github')
      assert.equal(body?.source?.repository, 'acme/app')
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        kind: 'expose', port: 4000, detection: { builder: 'dockerfile', envKeys: ['API_KEY'] },
      }))
      return
    }
    if (req.url === '/api/v1/ci' && req.method === 'GET') {
      assert.equal(body, null)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        configured: true, githubAppSlug: 'corevelos-ci',
        installations: [{
          installationId: 4201, accountLogin: 'acme-org', accountType: 'Organization', avatarUrl: null,
          suspended: false, repositoryCount: 2, projectId: 'prj_ci', connectedAt: '2026-12-26T00:00:00.000Z',
          internalSecret: 'never-expose-installation',
        }],
        runner: {
          templateReference: 'corevelos-ci-base', templateAvailable: true, templateError: null, runnerVersion: '2.339.1',
          sizes: [{ id: 'small', label: 'corevelos-small', aliases: ['corevelos-small'], cpuMilli: 2000, memoryMiB: 4096, enabled: true, internal: 'never-expose-size' }],
          maxConcurrentJobs: 2, maxQueuedJobs: 20, maxJobSeconds: 21600, debugRetentionSeconds: 1800,
        },
        publicRepos: { settings: ciSettings, canManage: true },
        canManage: true,
        stats: { active: 0, queued: 0, provisioning: 0, running: 0, succeededLast7Days: 1, failedLast7Days: 0, refusedLast7Days: 0, internalStat: 'never-expose-stat' },
        recentJobs: [ciJob],
        secretField: 'never-expose-overview',
      }))
      return
    }
    if (req.url?.startsWith('/api/v1/ci/jobs?') && req.method === 'GET') {
      assert.equal(body, null)
      const query = Object.fromEntries(new URL(req.url, 'http://127.0.0.1').searchParams)
      ciQueries.push(query)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        jobs: [ciJob], total: 1, limit: Number(query.limit), offset: Number(query.offset),
        extra: 'never-expose-jobs',
      }))
      return
    }
    if (req.url === `/api/v1/ci/jobs/${ciJobId}` && req.method === 'GET') {
      assert.equal(body, null)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        ...ciJob, events: [ciEvent], internalExtra: 'never-expose-detail',
      }))
      return
    }
    if (req.url === `/api/v1/ci/jobs/${ciJobId}/logs` && req.method === 'GET') {
      assert.equal(body, null)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        jobId: ciJobId, available: true, logs: 'setup\nbuild ok\n', truncated: false, byteLength: 15,
        reason: null, rawZip: 'never-expose-logs',
      }))
      return
    }
    if (req.url === '/api/v1/ci/public' && req.method === 'GET') {
      assert.equal(body, null)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        settings: ciSettings, canManage: true, extra: 'never-expose-public',
      }))
      return
    }
    if (req.url === '/api/v1/ci/public' && req.method === 'PUT') {
      ciSetBodies.push(body)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        settings: {
          allowPublicRepos: false, allowAnyonePublicRepos: false, publicRepoUsers: body.publicRepoUsers ?? [],
          updatedAt: '2026-12-26T00:00:05.000Z',
        },
        canManage: true,
      }))
      return
    }
    if (req.url === '/api/v1/ci/github/connect' && req.method === 'POST') {
      assert.equal(body, null)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        url: 'https://github.com/apps/corevelos-ci/installations/new?state=ci_state',
        extra: 'never-expose-connect',
      }))
      return
    }
    if (req.url === '/api/v1/ci/github/installations/403' && req.method === 'DELETE') {
      res.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { code: 'forbidden', message: 'session only' } }))
      return
    }
    if (req.url === '/api/v1/sandboxes/sbx_resize/resize' && req.method === 'POST') {
      resizeRequests.push(body)
      const cpuCount = body?.cpu === undefined ? 2 : body.cpu / 1000
      const memoryMB = body?.memory === undefined ? 1024 : body.memory
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        sandboxId: 'sbx_resize',
        cpuCount,
        memoryMB,
        cpuMilli: body?.cpu,
        extra: 'never-expose-resize',
      }))
      return
    }
    if (req.url === '/api/v1/ci/github/installations/4201' && req.method === 'DELETE') {
      assert.equal(body, null)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        disconnected: true, extra: 'never-expose-disconnect',
      }))
      return
    }
    if (req.url === `/api/v1/sandboxes/${sshSandboxId}/ssh-tokens` && req.method === 'POST') {
      assert.deepEqual(body, { label: 'laptop', ttlSeconds: 120 })
      res.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify({
        record: {
          ...sshTokenRecord, token: 'leaked-record-token', authorization: 'Bearer dummy-token', password: 'guest-password',
        },
        privateKey: sshPrivateKey,
        host: sshHost,
        port: 443,
        username: 'root',
        proxyCommand: sshProxyCommand,
        command: `corevelos sandbox ssh ${sshSandboxId}`,
        token: sshLegacyToken,
        authorization: 'Bearer dummy-token',
        password: 'guest-password',
      }))
      return
    }
    if (req.url === `/api/v1/sandboxes/${sshSandboxId}/ssh-tokens` && req.method === 'GET') {
      assert.equal(body, null)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        items: [{ ...sshTokenRecord, token: 'never-return-token', privateKey: 'never-return-private-key', authorization: 'Bearer dummy-token' }],
        sshAccess: { ...sshAccess, secretInternal: 'access-secret' },
        gateway: { host: 'ssh.corevelos.com', port: 2222, secretInternal: 'gateway-secret' },
        authorization: 'Bearer dummy-token',
      }))
      return
    }
    if (req.url === `/api/v1/sandboxes/${sshSandboxId}/ssh-tokens/tok_1` && req.method === 'DELETE') {
      assert.equal(body, null)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        revoked: true, authorization: 'Bearer dummy-token', token: 'leaked-revoke-token',
      }))
      return
    }
    if (req.url === `/api/v1/sandboxes/${sshSandboxId}/ssh-tokens` && req.method === 'DELETE') {
      assert.equal(body, null)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        revoked: 2, authorization: 'Bearer dummy-token', token: 'leaked-revoke-all-token',
      }))
      return
    }
    if (req.url === `/api/v1/sandboxes/${sshSandboxId}/ssh-keys` && req.method === 'POST') {
      assert.deepEqual(body, { publicKey: sshPublicKey, label: 'laptop', ttlSeconds: 3600 })
      res.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify({
        record: {
          ...sshKeyRecord, privateKey: 'never-expose-private-key', publicKey: sshPublicKey, authorization: 'Bearer dummy-token',
        },
        host: sshHost,
        port: 443,
        username: 'root',
        proxyCommand: sshProxyCommand,
        command: `ssh -i ~/.ssh/id_ed25519 -o ProxyCommand='${sshProxyCommand}' root@${sshSandboxId}`,
        authorization: 'Bearer dummy-token',
        password: 'guest-password',
      }))
      return
    }
    if (req.url === `/api/v1/sandboxes/${sshSandboxId}/ssh-keys` && req.method === 'GET') {
      assert.equal(body, null)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        items: [{ ...sshKeyRecord, privateKey: 'never-expose-private-key', publicKey: sshPublicKey, authorization: 'Bearer dummy-token' }],
        sshAccess: { ...sshAccess, secretInternal: 'access-secret' },
        gateway: { host: 'ssh.corevelos.com', port: 2222, secretInternal: 'gateway-secret' },
        authorization: 'Bearer dummy-token',
      }))
      return
    }
    if (req.url === `/api/v1/sandboxes/${sshSandboxId}/ssh-keys/key_1` && req.method === 'DELETE') {
      assert.equal(body, null)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        revoked: true, authorization: 'Bearer dummy-token', key: 'leaked-revoke-key',
      }))
      return
    }
    if (req.url === `/api/v1/sandboxes/${sshSandboxId}/ssh-keys` && req.method === 'DELETE') {
      assert.equal(body, null)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        revoked: 2, authorization: 'Bearer dummy-token', key: 'leaked-revoke-all-key',
      }))
      return
    }
    if (req.url === `/api/v1/sandboxes/${sshSandboxId}/ssh-audit` && req.method === 'GET') {
      assert.equal(body, null)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(sshAuditSnapshot))
      return
    }
    if (req.url === `/api/v1/sandboxes/${sshAuditBadSandboxId}/ssh-audit` && req.method === 'GET') {
      assert.equal(body, null)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        sandboxId: sshAuditBadSandboxId, username: 'corevelos', activeSessions: 0, accepted: 0, failed: 0,
        logAvailable: false, recent: 'not-an-array', alert: { threshold: 5, triggered: false },
        checkedAt: '2026-01-01T00:00:00.000Z',
      }))
      return
    }
    assert.match(req.url, /^\/api\/v1\/sandboxes\?limit=/)
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      sandboxes: [{ sandboxId: 'fixture-vm', state: 'running', trafficAccessToken: 'sensitive-output', metadata: { hidden: 'sensitive-output' } }],
    }))
  }).listen(0, '127.0.0.1')
  await once(mock, 'listening')
  const address = 'http://127.0.0.1:' + mock.address().port
  const client = new Client({ name: 'public-bridge-test', version: '1' })
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['dist/bin.js'],
    env: { COREVELOS_API_URL: address, COREVELOS_API_KEY: 'dummy-token' },
  })
  try {
    await client.connect(transport)
    const caps = client.getServerCapabilities()
    assert.ok(caps?.resources)
    assert.ok(caps?.extensions && 'io.modelcontextprotocol/skills' in caps.extensions)
    assert.equal(caps.extensions['io.modelcontextprotocol/skills']?.directoryRead, undefined)

    const listedTools = (await client.listTools()).tools
    const names = listedTools.map(tool => tool.name)
    assert.equal(names.length, 67)
    for (const name of [
      'ci_get_overview', 'ci_list_jobs', 'ci_get_job', 'ci_get_job_logs',
      'ci_get_public_repos', 'ci_set_public_repos', 'ci_connect_github', 'ci_disconnect_github',
    ]) {
      assert.ok(names.includes(name), `missing ${name}`)
    }
    assert.ok(names.includes('deploy_hosted_service'))
    assert.ok(names.includes('suggest_github_port'))
    assert.ok(names.includes('set_hosted_service_source'))
    assert.ok(names.includes('list_skills'))
    assert.ok(names.includes('get_skill'))
    assert.ok(names.includes('create_database'))
    assert.ok(names.includes('run_database_sql'))
    assert.ok(names.includes('byoc_summary'))
    assert.ok(names.includes('byoc_create_sandbox'))
    assert.ok(names.includes('byoc_run_command'))
    assert.ok(names.includes('byoc_kill_sandbox'))
    assert.ok(names.includes('create_ssh_token'))
    assert.ok(names.includes('list_ssh_tokens'))
    assert.ok(names.includes('revoke_ssh_token'))
    assert.ok(names.includes('revoke_all_ssh_tokens'))
    assert.ok(names.includes('add_ssh_key'))
    assert.ok(names.includes('list_ssh_keys'))
    assert.ok(names.includes('revoke_ssh_key'))
    assert.ok(names.includes('revoke_all_ssh_keys'))
    assert.ok(names.includes('ssh_audit'))
    assert.ok(names.includes('resize_sandbox'))

    const sshAnnotations = Object.fromEntries(
      listedTools
        .filter(tool => tool.name.includes('_ssh_') || tool.name === 'ssh_audit')
        .map(tool => [tool.name, {
          readOnlyHint: tool.annotations?.readOnlyHint,
          destructiveHint: tool.annotations?.destructiveHint,
        }]),
    )
    assert.deepEqual(sshAnnotations, {
      create_ssh_token: { readOnlyHint: false, destructiveHint: false },
      list_ssh_tokens: { readOnlyHint: true, destructiveHint: false },
      revoke_ssh_token: { readOnlyHint: false, destructiveHint: true },
      revoke_all_ssh_tokens: { readOnlyHint: false, destructiveHint: true },
      add_ssh_key: { readOnlyHint: false, destructiveHint: false },
      list_ssh_keys: { readOnlyHint: true, destructiveHint: false },
      revoke_ssh_key: { readOnlyHint: false, destructiveHint: true },
      revoke_all_ssh_keys: { readOnlyHint: false, destructiveHint: true },
      ssh_audit: { readOnlyHint: true, destructiveHint: false },
    })
    const ciAnnotations = Object.fromEntries(
      listedTools
        .filter(tool => tool.name.startsWith('ci_'))
        .map(tool => [tool.name, {
          readOnlyHint: tool.annotations?.readOnlyHint,
          destructiveHint: tool.annotations?.destructiveHint,
        }]),
    )
    assert.deepEqual(ciAnnotations, {
      ci_get_overview: { readOnlyHint: true, destructiveHint: false },
      ci_list_jobs: { readOnlyHint: true, destructiveHint: false },
      ci_get_job: { readOnlyHint: true, destructiveHint: false },
      ci_get_job_logs: { readOnlyHint: true, destructiveHint: false },
      ci_get_public_repos: { readOnlyHint: true, destructiveHint: false },
      ci_set_public_repos: { readOnlyHint: false, destructiveHint: false },
      ci_connect_github: { readOnlyHint: false, destructiveHint: false },
      ci_disconnect_github: { readOnlyHint: false, destructiveHint: true },
    })

    const result = await client.callTool({ name: 'list_sandboxes', arguments: { limit: 1 } })
    const text = JSON.stringify(result)
    assert.match(text, /fixture-vm/)
    assert.doesNotMatch(text, /dummy-token|sensitive-output/)

    const resizeAnnotations = Object.fromEntries(
      listedTools
        .filter(tool => tool.name === 'resize_sandbox')
        .map(tool => [tool.name, {
          readOnlyHint: tool.annotations?.readOnlyHint,
          destructiveHint: tool.annotations?.destructiveHint,
        }]),
    )
    assert.deepEqual(resizeAnnotations, {
      resize_sandbox: { readOnlyHint: false, destructiveHint: false },
    })

    const resizeBoth = await client.callTool({
      name: 'resize_sandbox',
      arguments: { sandboxId: 'sbx_resize', cpu: 4000, memory: 2304 },
    })
    assert.deepEqual(JSON.parse(resizeBoth.content[0].text), {
      sandboxId: 'sbx_resize',
      cpuCount: 4,
      memoryMB: 2304,
    })
    assert.doesNotMatch(JSON.stringify(resizeBoth), /never-expose-resize|cpuMilli|dummy-token/)
    assert.deepEqual(resizeRequests[0], { cpu: 4000, memory: 2304 })

    const resizeMemoryOnly = await client.callTool({
      name: 'resize_sandbox',
      arguments: { sandboxId: 'sbx_resize', memory: 2048 },
    })
    assert.deepEqual(JSON.parse(resizeMemoryOnly.content[0].text), {
      sandboxId: 'sbx_resize',
      cpuCount: 2,
      memoryMB: 2048,
    })
    assert.deepEqual(resizeRequests[1], { memory: 2048 })

    const resizeMissing = await client.callTool({
      name: 'resize_sandbox',
      arguments: { sandboxId: 'sbx_resize' },
    })
    assert.equal(resizeMissing.isError, true)

    const resizeInvalidCpu = await client.callTool({
      name: 'resize_sandbox',
      arguments: { sandboxId: 'sbx_resize', cpu: 1500 },
    })
    assert.equal(resizeInvalidCpu.isError, true)
    assert.match(resizeInvalidCpu.content[0].text, /cpu must be a whole vCPU multiple/)

    const resizeInvalidMemory = await client.callTool({
      name: 'resize_sandbox',
      arguments: { sandboxId: 'sbx_resize', memory: 1000 },
    })
    assert.equal(resizeInvalidMemory.isError, true)
    assert.match(resizeInvalidMemory.content[0].text, /memory must be a 128 MiB multiple/)

    assert.equal(resizeRequests.length, 2, 'missing cpu/memory never calls the API')

    // CI runners: reads, filtered job list, detail timeline, GitHub logs, public-repo safety and session-only mutations
    const ciOverview = await client.callTool({ name: 'ci_get_overview', arguments: {} })
    const ciOverviewJson = JSON.parse(ciOverview.content[0].text)
    assert.equal(ciOverviewJson.configured, true)
    assert.equal(ciOverviewJson.installations[0].installationId, 4201)
    assert.equal(ciOverviewJson.runner.sizes[0].label, 'corevelos-small')
    assert.equal(ciOverviewJson.recentJobs[0].jobId, ciJobId)
    assert.equal(ciOverviewJson.stats.succeededLast7Days, 1)
    assert.doesNotMatch(JSON.stringify(ciOverview), /never-expose|dummy-token/)

    const ciList = await client.callTool({
      name: 'ci_list_jobs',
      arguments: { status: 'active', repository: 'acme/private-api', limit: 10, offset: 5 },
    })
    assert.equal(JSON.parse(ciList.content[0].text).total, 1)
    assert.deepEqual(ciQueries[0], { status: 'active', repository: 'acme/private-api', limit: '10', offset: '5' })
    const ciListDefault = await client.callTool({ name: 'ci_list_jobs', arguments: {} })
    assert.deepEqual(ciQueries[1], { status: 'all', limit: '50', offset: '0' })
    assert.match(ciListDefault.content[0].text, new RegExp(ciJobId))
    assert.doesNotMatch(JSON.stringify(ciList), /never-expose|dummy-token/)

    const ciJobRes = await client.callTool({ name: 'ci_get_job', arguments: { jobId: ciJobId } })
    const ciJobJson = JSON.parse(ciJobRes.content[0].text)
    assert.equal(ciJobJson.status, 'succeeded')
    assert.equal(ciJobJson.events[0].type, 'queued')
    assert.doesNotMatch(JSON.stringify(ciJobRes), /never-expose|dummy-token/)

    const ciLogs = await client.callTool({ name: 'ci_get_job_logs', arguments: { jobId: ciJobId } })
    assert.equal(JSON.parse(ciLogs.content[0].text).available, true)
    assert.match(ciLogs.content[0].text, /build ok/)
    assert.doesNotMatch(JSON.stringify(ciLogs), /never-expose|dummy-token/)

    const ciPublic = await client.callTool({ name: 'ci_get_public_repos', arguments: {} })
    assert.equal(JSON.parse(ciPublic.content[0].text).settings.allowPublicRepos, true)
    assert.doesNotMatch(JSON.stringify(ciPublic), /never-expose/)

    const ciSet = await client.callTool({
      name: 'ci_set_public_repos',
      arguments: { allowPublicRepos: false, publicRepoUsers: ['octocat', 'hubot'] },
    })
    assert.deepEqual(JSON.parse(ciSet.content[0].text).settings.publicRepoUsers, ['octocat', 'hubot'])
    assert.deepEqual(ciSetBodies[0], { allowPublicRepos: false, publicRepoUsers: ['octocat', 'hubot'] })

    const ciConnect = await client.callTool({ name: 'ci_connect_github', arguments: {} })
    assert.deepEqual(JSON.parse(ciConnect.content[0].text), {
      url: 'https://github.com/apps/corevelos-ci/installations/new?state=ci_state',
    })
    assert.doesNotMatch(JSON.stringify(ciConnect), /never-expose/)

    const ciDisconnect = await client.callTool({ name: 'ci_disconnect_github', arguments: { installationId: 4201 } })
    assert.deepEqual(JSON.parse(ciDisconnect.content[0].text), { disconnected: true, installationId: 4201 })
    assert.doesNotMatch(JSON.stringify(ciDisconnect), /never-expose/)

    // Session-only mutations surface the API's 403 as a tool error.
    const ciForbidden = await client.callTool({ name: 'ci_disconnect_github', arguments: { installationId: 403 } })
    assert.equal(ciForbidden.isError, true)
    assert.match(ciForbidden.content[0].text, /HTTP 403/)

    // Direct WebSocket SSH: one-time ephemeral private key, guest authorized_keys, and scrubbed API credentials
    const sshTokenCreate = await client.callTool({
      name: 'create_ssh_token',
      arguments: { sandboxId: sshSandboxId, label: 'laptop', ttlSeconds: 120 },
    })
    assert.deepEqual(JSON.parse(sshTokenCreate.content[0].text), {
      privateKey: sshPrivateKey,
      host: sshHost,
      port: 443,
      username: 'root',
      proxyCommand: sshProxyCommand,
      command: `corevelos sandbox ssh ${sshSandboxId}`,
      record: sshTokenRecord,
    })
    assert.doesNotMatch(
      JSON.stringify(sshTokenCreate),
      /dummy-token|guest-password|leaked-record-token|authorization|legacy_one_time/,
    )
    const sshTokenList = await client.callTool({ name: 'list_ssh_tokens', arguments: { sandboxId: sshSandboxId } })
    assert.deepEqual(JSON.parse(sshTokenList.content[0].text), {
      items: [sshTokenRecord],
      sshAccess,
    })
    assert.doesNotMatch(
      JSON.stringify(sshTokenList),
      /never-return-token|never-return-private-key|access-secret|gateway-secret|dummy-token|authorization|gateway/,
    )
    const sshRevokeToken = await client.callTool({
      name: 'revoke_ssh_token',
      arguments: { sandboxId: sshSandboxId, tokenId: 'tok_1' },
    })
    assert.deepEqual(JSON.parse(sshRevokeToken.content[0].text), { revoked: true })
    assert.doesNotMatch(JSON.stringify(sshRevokeToken), /dummy-token|leaked-revoke-token/)
    const sshRevokeAllTokens = await client.callTool({
      name: 'revoke_all_ssh_tokens',
      arguments: { sandboxId: sshSandboxId },
    })
    assert.deepEqual(JSON.parse(sshRevokeAllTokens.content[0].text), { revoked: 2 })
    assert.doesNotMatch(JSON.stringify(sshRevokeAllTokens), /dummy-token|leaked-revoke-all-token/)
    const sshKeyCreate = await client.callTool({
      name: 'add_ssh_key',
      arguments: { sandboxId: sshSandboxId, publicKey: sshPublicKey, label: 'laptop', ttlSeconds: 3600 },
    })
    assert.deepEqual(JSON.parse(sshKeyCreate.content[0].text), {
      host: sshHost,
      port: 443,
      username: 'root',
      proxyCommand: sshProxyCommand,
      command: `ssh -i ~/.ssh/id_ed25519 -o ProxyCommand='${sshProxyCommand}' root@${sshSandboxId}`,
      record: sshKeyRecord,
    })
    assert.doesNotMatch(
      JSON.stringify(sshKeyCreate),
      /dummy-token|guest-password|never-expose-private-key|authorization|publicKey/,
    )
    const sshKeyList = await client.callTool({ name: 'list_ssh_keys', arguments: { sandboxId: sshSandboxId } })
    assert.deepEqual(JSON.parse(sshKeyList.content[0].text), {
      items: [sshKeyRecord],
      sshAccess,
    })
    assert.doesNotMatch(
      JSON.stringify(sshKeyList),
      /dummy-token|never-expose-private-key|access-secret|gateway-secret|authorization|publicKey|gateway/,
    )
    const sshRevokeKey = await client.callTool({
      name: 'revoke_ssh_key',
      arguments: { sandboxId: sshSandboxId, keyId: 'key_1' },
    })
    assert.deepEqual(JSON.parse(sshRevokeKey.content[0].text), { revoked: true })
    assert.doesNotMatch(JSON.stringify(sshRevokeKey), /dummy-token|leaked-revoke-key/)
    const sshRevokeAllKeys = await client.callTool({
      name: 'revoke_all_ssh_keys',
      arguments: { sandboxId: sshSandboxId },
    })
    assert.deepEqual(JSON.parse(sshRevokeAllKeys.content[0].text), { revoked: 2 })
    assert.doesNotMatch(JSON.stringify(sshRevokeAllKeys), /dummy-token|leaked-revoke-all-key/)

    // Read-only SSH audit snapshot: full projection, invalid response rejection, and non-root/gateway-free descriptions
    const sshAudit = await client.callTool({ name: 'ssh_audit', arguments: { sandboxId: sshSandboxId } })
    assert.deepEqual(JSON.parse(sshAudit.content[0].text), {
      sandboxId: sshSandboxId,
      username: 'corevelos',
      activeSessions: 2,
      accepted: 3,
      failed: 1,
      logAvailable: true,
      recent: [
        { event: 'accepted', user: 'corevelos', fingerprint: 'SHA256:fixture-fingerprint', source: '127.0.0.1', reason: 'publickey' },
        { event: 'failed', user: 'root', fingerprint: null, source: '127.0.0.1', reason: 'invalid-user' },
      ],
      alert: { threshold: 5, triggered: false },
      checkedAt: '2026-01-01T00:03:00.000Z',
    })
    assert.doesNotMatch(JSON.stringify(sshAudit), /never-expose|dummy-token|authorization/)
    const sshAuditInvalid = await client.callTool({ name: 'ssh_audit', arguments: { sandboxId: sshAuditBadSandboxId } })
    assert.equal(sshAuditInvalid.isError, true)

    const instructions = client.getInstructions()
    assert.ok(instructions)
    assert.match(instructions, /direct to guest sshd over WebSocket/)
    assert.match(instructions, /legacy SSH gateway is gone/)
    assert.match(instructions, /corevelos in managed cloud non-root mode/)
    assert.match(instructions, /terminates active guest sshd sessions/)
    assert.match(instructions, /expiry only blocks new logins/i)
    assert.match(instructions, /ssh_audit/)
    assert.doesNotMatch(instructions, /\/root\//)

    const toolDescriptions = Object.fromEntries(listedTools.map(tool => [tool.name, tool.description ?? '']))
    const sshToolNames = [
      'create_ssh_token', 'list_ssh_tokens', 'revoke_ssh_token', 'revoke_all_ssh_tokens',
      'add_ssh_key', 'list_ssh_keys', 'revoke_ssh_key', 'revoke_all_ssh_keys', 'ssh_audit',
    ]
    for (const name of sshToolNames) {
      assert.ok(toolDescriptions[name], `missing description for ${name}`)
      assert.match(toolDescriptions[name], /WebSocket|SSH audit snapshot/, `description for ${name} should mention direct WebSocket SSH or audit`)
      assert.doesNotMatch(toolDescriptions[name], /\/root\//, `description for ${name} should not assume /root`)
    }
    assert.match(toolDescriptions.create_ssh_token, /legacy SSH gateway removed/)
    assert.match(toolDescriptions.create_ssh_token, /corevelos in managed cloud non-root mode/)
    assert.match(toolDescriptions.create_ssh_token, /rotated on first grant/)
    assert.match(toolDescriptions.list_ssh_tokens, /legacy gateway is gone/)
    assert.match(toolDescriptions.list_ssh_keys, /legacy gateway is gone/)
    assert.match(toolDescriptions.revoke_ssh_token, /terminates the sandbox's active guest sshd sessions/)
    assert.match(toolDescriptions.revoke_ssh_key, /Expiry alone only blocks new logins/)
    assert.match(toolDescriptions.ssh_audit, /active guest sshd session count/)
    assert.match(toolDescriptions.ssh_audit, /alert threshold\/triggered/)

    // Managed PostgreSQL create_database scrubs plaintext password/URIs and run_database_sql executes cleanly
    const dbCreate = await client.callTool({ name: 'create_database', arguments: { name: 'demo' } })
    const dbText = JSON.stringify(dbCreate)
    assert.match(dbText, /db_1234567890/)
    assert.doesNotMatch(dbText, /super-secret-db-password/)
    const dbQuery = await client.callTool({ name: 'run_database_sql', arguments: { databaseId: 'db_1234567890', sql: 'SELECT 1 AS ok', readOnly: true } })
    assert.equal(JSON.parse(dbQuery.content[0].text).rows[0].ok, 1)

    // Self-Serve BYOC tools
    const byocSum = await client.callTool({ name: 'byoc_summary', arguments: {} })
    assert.equal(JSON.parse(byocSum.content[0].text).eligibility.eligible, true)
    const byocNodes = await client.callTool({ name: 'byoc_list_nodes', arguments: {} })
    assert.equal(JSON.parse(byocNodes.content[0].text).items[0].id, 'node_1')
    assert.doesNotMatch(JSON.stringify(byocNodes), /never-expose/)
    const byocSb = await client.callTool({ name: 'byoc_create_sandbox', arguments: { nodeId: 'node_1' } })
    assert.equal(JSON.parse(byocSb.content[0].text).sandboxId, 'sbx_byoc_1')
    const byocExec = await client.callTool({ name: 'byoc_run_command', arguments: { sandboxId: 'sbx_byoc_1', command: 'id' } })
    assert.equal(JSON.parse(byocExec.content[0].text).stdout, 'byoc:id\n')
    const byocKill = await client.callTool({ name: 'byoc_kill_sandbox', arguments: { sandboxId: 'sbx_byoc_1' } })
    assert.equal(JSON.parse(byocKill.content[0].text).killed, true)

    // Hosting GitHub port detection tool sends nested source payload
    const ghPort = await client.callTool({
      name: 'suggest_github_port',
      arguments: {
        projectId: 'prj_1',
        source: { kind: 'github', repository: 'acme/app', ref: 'main' },
      },
    })
    assert.equal(JSON.parse(ghPort.content[0].text).port, 4000)

    // SEP-2640 skills/list + exact byte-size / SHA-256 parity on every skill:// resource
    const listed = await client.request({ method: 'skills/list', params: {} }, SkillsListResultSchema)
    assert.equal(listed.skills.length, 14)
    assert.equal(listed.cacheScope, 'public')
    let totalResources = 0
    for (const skill of listed.skills) {
      assert.equal(skill.uri, `skill://${skill.frontmatter.name}/SKILL.md`)
      for (const res of skill.resources) {
        totalResources++
        const read = await client.readResource({ uri: res.uri })
        assert.equal(read.contents.length, 1)
        const content = read.contents[0]
        assert.ok('text' in content && typeof content.text === 'string')
        const rawBytes = Buffer.from(content.text, 'utf8')
        assert.equal(rawBytes.byteLength, res.size, `Size mismatch for ${res.uri}`)
        const digest = `sha256:${createHash('sha256').update(rawBytes).digest('hex')}`
        assert.equal(digest, res.digest, `Digest mismatch for ${res.uri}`)
      }
    }
    assert.equal(totalResources, 27)

    // SEP-2640 skills/get + unknown URI -32602
    const got = await client.request(
      { method: 'skills/get', params: { uri: 'skill://corevelos/SKILL.md' } },
      SkillsGetResultSchema,
    )
    assert.equal(got.skill.frontmatter.name, 'corevelos')
    await assert.rejects(
      client.request({ method: 'skills/get', params: { uri: 'skill://does-not-exist/SKILL.md' } }, SkillsGetResultSchema),
      /-32602|No skill is served/,
    )

    // Pre-SEP-2640 fallback tools
    const fallbackList = await client.callTool({ name: 'list_skills', arguments: {} })
    const parsedList = JSON.parse(fallbackList.content[0].text)
    assert.equal(parsedList.skills.length, 14)

    const fallbackGet = await client.callTool({
      name: 'get_skill',
      arguments: { name: 'corevelos', path: 'references/surfaces-and-auth.md' },
    })
    const parsedGet = JSON.parse(fallbackGet.content[0].text)
    assert.equal(parsedGet.uri, 'skill://corevelos/references/surfaces-and-auth.md')
    assert.equal(Buffer.byteLength(parsedGet.content, 'utf8'), parsedGet.size)

    const traversal = await client.callTool({
      name: 'get_skill',
      arguments: { name: 'corevelos', path: '../etc/passwd' },
    })
    assert.equal(traversal.isError, true)
  } finally {
    await client.close()
    mock.closeAllConnections()
    await new Promise(resolve => mock.close(resolve))
  }
})

test('Streamable HTTP accepts native loopback requests, serves SEP-2640 skills, and denies Origin/missing auth', async () => {
  const http = await startLoopbackHttp(0)
  const endpoint = 'http://127.0.0.1:' + http.address().port + '/mcp'
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }
  const parseResponse = async (res) => {
    const text = await res.text()
    const frame = res.headers.get('content-type')?.startsWith('text/event-stream')
      ? text.split('\n').find(line => line.startsWith('data: '))?.slice(6)
      : text
    return JSON.parse(frame)
  }
  const initBody = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'fixture', version: '1' } },
  })
  try {
    assert.equal((await fetch(endpoint, { method: 'POST', headers, body: initBody })).status, 401)
    const auth = { ...headers, authorization: 'Bearer dummy-token' }
    assert.equal((await fetch(endpoint, { method: 'POST', headers: { ...auth, origin: 'https://example.test' }, body: initBody })).status, 403)

    const initialized = await fetch(endpoint, { method: 'POST', headers: auth, body: initBody })
    assert.equal(initialized.status, 200)
    const initJson = await parseResponse(initialized)
    assert.equal(initJson.result.serverInfo.name, 'corevelos')
    assert.equal(initJson.result.serverInfo.version, '1.10.0')
    assert.ok('io.modelcontextprotocol/skills' in initJson.result.capabilities.extensions)

    const listRes = await fetch(endpoint, {
      method: 'POST',
      headers: { ...auth, 'mcp-protocol-version': '2025-11-25' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'skills/list', params: {} }),
    })
    assert.equal(listRes.status, 200)
    const listJson = await parseResponse(listRes)
    assert.equal(listJson.result.resultType, 'complete')
    assert.equal(listJson.result.skills.length, 14)
  } finally {
    http.closeAllConnections()
    await new Promise(resolve => http.close(resolve))
  }
})

test('CI tool group selection and read-only filtering', async () => {
  const { selectTools } = await import('../dist/server.js')
  assert.equal(selectTools().length, 67)
  assert.ok(selectTools().some(tool => tool.name === 'resize_sandbox'))
  assert.ok(selectTools().some(tool => tool.name === 'ci_get_overview'))
  assert.ok(selectTools().some(tool => tool.name === 'ssh_audit'))
  assert.equal(selectTools({ groups: ['databases'] }).some(tool => tool.name === 'ssh_audit'), false)
  assert.equal(selectTools({ groups: ['sandbox'], readOnly: true }).some(tool => tool.name === 'ssh_audit'), true)
  const ciOnly = selectTools({ groups: ['ci'] })
  assert.deepEqual(ciOnly.map(tool => tool.name), [
    'ci_get_overview', 'ci_list_jobs', 'ci_get_job', 'ci_get_job_logs',
    'ci_get_public_repos', 'ci_set_public_repos', 'ci_connect_github', 'ci_disconnect_github',
  ])
  assert.deepEqual(
    selectTools({ groups: ['ci'], readOnly: true }).map(tool => tool.name),
    ['ci_get_overview', 'ci_list_jobs', 'ci_get_job', 'ci_get_job_logs', 'ci_get_public_repos'],
  )
  assert.equal(selectTools({ profile: 'sandbox' }).some(tool => tool.name.startsWith('ci_')), false)
  assert.equal(selectTools({ groups: ['sandbox'], readOnly: true }).some(tool => tool.name === 'resize_sandbox'), false)
})
