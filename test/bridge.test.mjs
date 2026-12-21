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
  const mock = createServer(async (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer dummy-token')
    assert.equal(req.headers['x-corevelos-client'], 'corevelos-mcp/1.5.0')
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

    const names = (await client.listTools()).tools.map(tool => tool.name)
    assert.equal(names.length, 49)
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

    const result = await client.callTool({ name: 'list_sandboxes', arguments: { limit: 1 } })
    const text = JSON.stringify(result)
    assert.match(text, /fixture-vm/)
    assert.doesNotMatch(text, /dummy-token|sensitive-output/)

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
    assert.equal(listed.skills.length, 13)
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
    assert.equal(totalResources, 26)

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
    assert.equal(parsedList.skills.length, 13)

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
    assert.equal(initJson.result.serverInfo.version, '1.5.0')
    assert.ok('io.modelcontextprotocol/skills' in initJson.result.capabilities.extensions)

    const listRes = await fetch(endpoint, {
      method: 'POST',
      headers: { ...auth, 'mcp-protocol-version': '2025-11-25' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'skills/list', params: {} }),
    })
    assert.equal(listRes.status, 200)
    const listJson = await parseResponse(listRes)
    assert.equal(listJson.result.resultType, 'complete')
    assert.equal(listJson.result.skills.length, 13)
  } finally {
    http.closeAllConnections()
    await new Promise(resolve => http.close(resolve))
  }
})
