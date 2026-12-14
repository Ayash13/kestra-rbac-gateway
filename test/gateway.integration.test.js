import http from 'node:http';
import AdmZip from 'adm-zip';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../src/app.js';

const EXPECTED_BASIC = `Basic ${Buffer.from('kestra-svc@local:SvcPass123').toString('base64')}`;

function createMockKestraServer() {
  const receivedRequests = [];
  const executions = {
    'exec-a-1': { id: 'exec-a-1', namespace: 'team-a', flowId: 'etl' },
    'exec-b-1': { id: 'exec-b-1', namespace: 'team-b', flowId: 'payroll' }
  };

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      receivedRequests.push({
        method: req.method,
        url: req.url,
        authorization: req.headers.authorization,
        cookie: req.headers.cookie,
        origin: req.headers.origin,
        secFetchSite: req.headers['sec-fetch-site']
      });

      // Enforce Kestra Basic Auth just like Kestra OSS v0.24+
      if (req.headers.authorization !== EXPECTED_BASIC) {
        res.writeHead(401, { 'www-authenticate': 'Basic realm="Kestra"' });
        res.end(JSON.stringify({ message: 'Unauthorized at Kestra' }));
        return;
      }

      const pathname = req.url.split('?')[0];

      // UI page
      if (pathname === '/' || pathname === '/ui' || pathname === '/ui/') {
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'www-authenticate': 'Basic realm="Kestra"'
        });
        res.end('<!doctype html><html><body><div id="app">Kestra UI</div></body></html>');
        return;
      }

      // Flows search
      if (pathname === '/api/v1/main/flows/search') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            total: 3,
            results: [
              { id: 'f1', namespace: 'team-a' },
              { id: 'f2', namespace: 'team-a.etl' },
              { id: 'f3', namespace: 'team-b' }
            ]
          })
        );
        return;
      }

      // Distinct namespaces
      if (pathname === '/api/v1/main/flows/distinct-namespaces') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(['team-a', 'team-a.etl', 'team-b', 'finance']));
        return;
      }

      // Namespaces search
      if (pathname === '/api/v1/main/namespaces/search') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            total: 2,
            results: [{ id: 'team-a' }, { id: 'team-b' }]
          })
        );
        return;
      }

      // Export ZIP containing team-a and team-b
      if (pathname === '/api/v1/main/flows/export/by-query') {
        const zip = new AdmZip();
        zip.addFile('team-a.f1.yml', Buffer.from('id: f1\nnamespace: team-a\ntasks: []\n'));
        zip.addFile('team-b.f2.yml', Buffer.from('id: f2\nnamespace: team-b\ntasks: []\n'));
        res.writeHead(200, { 'content-type': 'application/zip' });
        res.end(zip.toBuffer());
        return;
      }

      // Execution lookup
      const execMatch = pathname.match(/^\/api\/v1\/main\/executions\/([^/]+)$/);
      if (req.method === 'GET' && execMatch) {
        const ex = executions[execMatch[1]];
        if (!ex) {
          res.writeHead(404, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ message: 'Not Found' }));
          return;
        }
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(ex));
        return;
      }

      // SSE follow
      const sseMatch = pathname.match(/^\/api\/v1\/main\/executions\/([^/]+)\/follow$/);
      if (req.method === 'GET' && sseMatch) {
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
        res.write(`data: ${JSON.stringify({ id: sseMatch[1], state: 'RUNNING' })}\n\n`);
        res.write(`data: ${JSON.stringify({ id: sseMatch[1], state: 'SUCCESS' })}\n\n`);
        res.end();
        return;
      }

      // Default echo response for authorized Kestra endpoints
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          method: req.method,
          path: pathname,
          bodyLength: body.length
        })
      );
    });
  });

  return { server, receivedRequests };
}

describe('kestra-rbac-gateway integration', () => {
  let mockKestra;
  let kestraUrl;
  let appCtx;
  let gwUrl;

  let adminToken;
  let viewerToken;
  let operatorApiKey;
  let devToken;

  beforeAll(async () => {
    mockKestra = createMockKestraServer();
    await new Promise((resolve) => mockKestra.server.listen(0, '127.0.0.1', resolve));
    const kAddr = mockKestra.server.address();
    kestraUrl = `http://127.0.0.1:${kAddr.port}`;

    appCtx = await buildApp({
      NODE_ENV: 'test',
      DB_PATH: ':memory:',
      KESTRA_URL: kestraUrl,
      KESTRA_BASIC_USER: 'kestra-svc@local',
      KESTRA_BASIC_PASS: 'SvcPass123',
      JWT_SECRET: 'test-jwt-secret-key-at-least-32-chars-long',
      SEED_ADMIN_EMAIL: 'admin@test.local',
      SEED_ADMIN_PASS: 'SuperAdmin123!'
    });

    await appCtx.fastify.listen({ port: 0, host: '127.0.0.1' });
    const gAddr = appCtx.fastify.server.address();
    gwUrl = `http://127.0.0.1:${gAddr.port}`;

    // Login as seeded superadmin
    const loginRes = await fetch(`${gwUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'admin@test.local', password: 'SuperAdmin123!' })
    });
    expect(loginRes.status).toBe(200);
    adminToken = (await loginRes.json()).token;

    const rolesRes = await fetch(`${gwUrl}/gw-admin/api/roles`, {
      headers: { authorization: `Bearer ${adminToken}` }
    });
    const roles = (await rolesRes.json()).results;
    const roleId = (name) => roles.find((r) => r.name === name).id;

    // Create viewer, operator, developer users
    async function createUser(email, password) {
      const r = await fetch(`${gwUrl}/gw-admin/api/users`, {
        method: 'POST',
        headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ email, displayName: email, password })
      });
      expect(r.status).toBe(201);
      return r.json();
    }

    const viewer = await createUser('viewer@test.local', 'Password123!');
    const operator = await createUser('operator@test.local', 'Password123!');
    const dev = await createUser('dev@test.local', 'Password123!');

    // Create group "team-a-ops" and bind operator via group membership
    const groupRes = await fetch(`${gwUrl}/gw-admin/api/groups`, {
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'team-a-ops' })
    });
    const group = await groupRes.json();

    await fetch(`${gwUrl}/gw-admin/api/groups/${group.id}/members/${operator.id}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
      body: '{}'
    });

    // Assign bindings
    async function bind(subjectType, subjectId, rName, namespacePattern) {
      const r = await fetch(`${gwUrl}/gw-admin/api/bindings`, {
        method: 'POST',
        headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ subjectType, subjectId, roleId: roleId(rName), namespacePattern })
      });
      expect(r.status).toBe(201);
    }

    await bind('user', viewer.id, 'viewer', 'team-a.*');
    await bind('group', group.id, 'operator', 'team-a.*');
    await bind('user', dev.id, 'developer', 'team-a.*');

    // Login viewer & dev
    viewerToken = (
      await (
        await fetch(`${gwUrl}/auth/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: 'viewer@test.local', password: 'Password123!' })
        })
      ).json()
    ).token;

    devToken = (
      await (
        await fetch(`${gwUrl}/auth/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: 'dev@test.local', password: 'Password123!' })
        })
      ).json()
    ).token;

    // Issue scoped API token for operator
    const tokRes = await fetch(`${gwUrl}/gw-admin/api/tokens`, {
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ userId: operator.id, name: 'ci-operator' })
    });
    expect(tokRes.status).toBe(201);
    operatorApiKey = (await tokRes.json()).rawToken;
  });

  afterAll(async () => {
    await appCtx.fastify.close();
    await new Promise((resolve) => mockKestra.server.close(resolve));
  });

  it('blocks unauthenticated API calls with 401 and redirects browser navigation to /auth/login', async () => {
    const apiRes = await fetch(`${gwUrl}/api/v1/main/flows/search`);
    expect(apiRes.status).toBe(401);

    const navRes = await fetch(`${gwUrl}/ui/`, {
      headers: { accept: 'text/html' },
      redirect: 'manual'
    });
    expect(navRes.status).toBe(302);
    expect(navRes.headers.get('location')).toBe('/auth/login?next=%2Fui%2F');
  });

  it('enforces viewer read-only namespace isolation and filters search/list endpoints', async () => {
    // Allowed namespace read
    const okFlow = await fetch(`${gwUrl}/api/v1/main/flows/team-a/f1`, {
      headers: { authorization: `Bearer ${viewerToken}` }
    });
    expect(okFlow.status).toBe(200);

    // Denied other namespace read
    const deniedNs = await fetch(`${gwUrl}/api/v1/main/flows/team-b/f3`, {
      headers: { authorization: `Bearer ${viewerToken}` }
    });
    expect(deniedNs.status).toBe(403);

    // Denied execution trigger & KV write
    const deniedExec = await fetch(`${gwUrl}/api/v1/main/executions/team-a/f1`, {
      method: 'POST',
      headers: { authorization: `Bearer ${viewerToken}` }
    });
    expect(deniedExec.status).toBe(403);

    const deniedKv = await fetch(`${gwUrl}/api/v1/main/namespaces/team-a/kv/db_url`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${viewerToken}`, 'content-type': 'text/plain' },
      body: 'postgres://secret'
    });
    expect(deniedKv.status).toBe(403);

    // Filtered flows/search strips team-b
    const searchRes = await fetch(`${gwUrl}/api/v1/main/flows/search`, {
      headers: { authorization: `Bearer ${viewerToken}` }
    });
    expect(searchRes.status).toBe(200);
    const searchData = await searchRes.json();
    expect(searchData.results.map((r) => r.namespace)).toEqual(['team-a', 'team-a.etl']);
    expect(searchData.total).toBe(2);

    // Filtered distinct-namespaces
    const distinctRes = await fetch(`${gwUrl}/api/v1/main/flows/distinct-namespaces`, {
      headers: { authorization: `Bearer ${viewerToken}` }
    });
    expect(await distinctRes.json()).toEqual(['team-a', 'team-a.etl']);

    // Filtered namespaces/search
    const nsRes = await fetch(`${gwUrl}/api/v1/main/namespaces/search`, {
      headers: { authorization: `Bearer ${viewerToken}` }
    });
    expect((await nsRes.json()).results.map((n) => n.id)).toEqual(['team-a']);
  });

  it('authorizes group-bound operator via scoped API token including execution lookup and SSE streaming', async () => {
    // Trigger flow in team-a
    const runOk = await fetch(`${gwUrl}/api/v1/main/executions/team-a/etl`, {
      method: 'POST',
      headers: { authorization: `Bearer ${operatorApiKey}` }
    });
    expect(runOk.status).toBe(200);

    // Kill execution belonging to team-a (resolved via Kestra lookup)
    const killOk = await fetch(`${gwUrl}/api/v1/main/executions/exec-a-1/kill`, {
      method: 'POST',
      headers: { authorization: `Bearer ${operatorApiKey}` }
    });
    expect(killOk.status).toBe(200);

    // Denied killing execution belonging to team-b
    const killDenied = await fetch(`${gwUrl}/api/v1/main/executions/exec-b-1/kill`, {
      method: 'POST',
      headers: { authorization: `Bearer ${operatorApiKey}` }
    });
    expect(killDenied.status).toBe(403);

    // SSE follow allowed for team-a
    const sseOk = await fetch(`${gwUrl}/api/v1/main/executions/exec-a-1/follow`, {
      headers: { authorization: `Bearer ${operatorApiKey}` }
    });
    expect(sseOk.status).toBe(200);
    expect(sseOk.headers.get('content-type')).toContain('text/event-stream');
    const sseText = await sseOk.text();
    expect(sseText).toContain('"state":"RUNNING"');
    expect(sseText).toContain('"state":"SUCCESS"');

    // SSE follow denied for team-b
    const sseDenied = await fetch(`${gwUrl}/api/v1/main/executions/exec-b-1/follow`, {
      headers: { authorization: `Bearer ${operatorApiKey}` }
    });
    expect(sseDenied.status).toBe(403);

    // Operator cannot create/edit flows
    const flowDenied = await fetch(`${gwUrl}/api/v1/main/flows`, {
      method: 'POST',
      headers: { authorization: `Bearer ${operatorApiKey}`, 'content-type': 'application/x-yaml' },
      body: 'id: new_flow\nnamespace: team-a\ntasks: []\n'
    });
    expect(flowDenied.status).toBe(403);
  });

  it('prevents YAML spoofing, enforces ZIP import/export boundaries, and manages KV/Files for developers', async () => {
    // Valid flow create in team-a.etl
    const createOk = await fetch(`${gwUrl}/api/v1/main/flows`, {
      method: 'POST',
      headers: { authorization: `Bearer ${devToken}`, 'content-type': 'application/x-yaml' },
      body: 'id: my_etl\nnamespace: team-a.etl\ntasks: []\n'
    });
    expect(createOk.status).toBe(200);

    // Spoofed PUT: URL says team-a, YAML body says team-b -> rejected with 400
    const spoofedPut = await fetch(`${gwUrl}/api/v1/main/flows/team-a/my_etl`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${devToken}`, 'content-type': 'application/x-yaml' },
      body: 'id: my_etl\nnamespace: team-b\ntasks: []\n'
    });
    expect(spoofedPut.status).toBe(400);

    // ZIP import containing an unauthorized namespace -> rejected with 403
    const badZip = new AdmZip();
    badZip.addFile('a.yml', Buffer.from('id: f1\nnamespace: team-a\ntasks: []\n'));
    badZip.addFile('b.yml', Buffer.from('id: f2\nnamespace: team-b\ntasks: []\n'));
    const badImportRes = await fetch(`${gwUrl}/api/v1/main/flows/import`, {
      method: 'POST',
      headers: { authorization: `Bearer ${devToken}`, 'content-type': 'application/zip' },
      body: badZip.toBuffer()
    });
    expect(badImportRes.status).toBe(403);

    // ZIP import containing only team-a -> allowed
    const goodZip = new AdmZip();
    goodZip.addFile('a.yml', Buffer.from('id: f1\nnamespace: team-a.etl\ntasks: []\n'));
    const goodImportRes = await fetch(`${gwUrl}/api/v1/main/flows/import`, {
      method: 'POST',
      headers: { authorization: `Bearer ${devToken}`, 'content-type': 'application/zip' },
      body: goodZip.toBuffer()
    });
    expect(goodImportRes.status).toBe(200);

    // Export ZIP strips team-b entry
    const exportRes = await fetch(`${gwUrl}/api/v1/main/flows/export/by-query`, {
      headers: { authorization: `Bearer ${devToken}` }
    });
    expect(exportRes.status).toBe(200);
    const outZip = new AdmZip(Buffer.from(await exportRes.arrayBuffer()));
    expect(outZip.getEntries().map((e) => e.entryName)).toEqual(['team-a.f1.yml']);

    // KV store & Namespace files allowed in team-a, denied in team-b
    const kvOk = await fetch(`${gwUrl}/api/v1/main/namespaces/team-a/kv/api_key`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${devToken}`, 'content-type': 'text/plain' },
      body: '12345'
    });
    expect(kvOk.status).toBe(200);

    const fileDenied = await fetch(`${gwUrl}/api/v1/main/namespaces/team-b/files?path=/script.py`, {
      method: 'POST',
      headers: { authorization: `Bearer ${devToken}`, 'content-type': 'text/plain' },
      body: 'print(1)'
    });
    expect(fileDenied.status).toBe(403);

    // Fail-closed unknown route returns 403
    const unknownRes = await fetch(`${gwUrl}/api/v1/main/secret-admin-endpoint`, {
      headers: { authorization: `Bearer ${devToken}` }
    });
    expect(unknownRes.status).toBe(403);
  });

  it('injects ui-bridge.js on Kestra UI HTML, strips www-authenticate, never forwards user auth upstream, and writes audit logs', async () => {
    const uiRes = await fetch(`${gwUrl}/ui/`, {
      headers: { authorization: `Bearer ${viewerToken}`, accept: 'text/html' }
    });
    expect(uiRes.status).toBe(200);
    expect(uiRes.headers.get('www-authenticate')).toBeNull();
    const html = await uiRes.text();
    expect(html).toContain('<script src="/auth/ui-bridge.js" defer></script>');

    // Verify every upstream request used Kestra Basic Auth and stripped browser CSRF/auth headers
    for (const req of mockKestra.receivedRequests) {
      expect(req.authorization).toBe(EXPECTED_BASIC);
      expect(req.cookie).toBeUndefined();
      expect(req.origin).toBeUndefined();
      expect(req.secFetchSite).toBeUndefined();
    }

    // Verify audit logs captured DENY events and block non-admins from admin API
    const nonAdminAudit = await fetch(`${gwUrl}/gw-admin/api/audit-logs`, {
      headers: { authorization: `Bearer ${viewerToken}` }
    });
    expect(nonAdminAudit.status).toBe(403);

    const adminAudit = await fetch(`${gwUrl}/gw-admin/api/audit-logs?decision=DENY`, {
      headers: { authorization: `Bearer ${adminToken}` }
    });
    expect(adminAudit.status).toBe(200);
    const auditData = await adminAudit.json();
    expect(auditData.total).toBeGreaterThan(0);
    expect(auditData.results.every((r) => r.decision === 'DENY')).toBe(true);
  });
});
