import assert from 'node:assert/strict';

const BASE = process.env.GATEWAY_URL || 'http://127.0.0.1:3080';

async function req(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, opts);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-json
  }
  return { status: res.status, headers: res.headers, text, json };
}

console.log(`Running LIVE E2E RBAC test against ${BASE} ...`);

// 1. Verify Kestra port 8080 is NOT exposed on localhost
let directKestraBlocked = false;
try {
  await fetch('http://127.0.0.1:8080/api/v1/configs', { signal: AbortSignal.timeout(1500) });
} catch {
  directKestraBlocked = true;
}
assert.equal(directKestraBlocked, true, 'Direct Kestra port 8080 must NOT be reachable from host');
console.log('✓ 1. Direct Kestra port 8080 is not exposed');

// 2. Unauthenticated blocked
const unauthApi = await req('/api/v1/main/flows/search');
assert.equal(unauthApi.status, 401);
const unauthUi = await fetch(`${BASE}/ui/`, { headers: { accept: 'text/html' }, redirect: 'manual' });
assert.equal(unauthUi.status, 302);
console.log('✓ 2. Unauthenticated API (401) & UI redirect (302)');

// 3. Superadmin login
const adminLogin = await req('/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    email: process.env.SEED_ADMIN_EMAIL || 'superadmin@company.local',
    password: process.env.SEED_ADMIN_PASS || 'SuperAdmin123!'
  })
});
assert.equal(adminLogin.status, 200, `Admin login failed: ${adminLogin.text}`);
const adminAuth = { authorization: `Bearer ${adminLogin.json.token}` };
console.log('✓ 3. Superadmin authenticated');

// 4. Create real flows in Kestra 2.0.15 for team-a and team-b
const flowA = `id: hello_a
namespace: team-a
tasks:
  - id: log_a
    type: io.kestra.plugin.core.log.Log
    message: "Hello from team A"
`;
const flowB = `id: hello_b
namespace: team-b
tasks:
  - id: log_b
    type: io.kestra.plugin.core.log.Log
    message: "Secret from team B"
`;

async function upsertFlow(ns, id, yamlBody) {
  let r = await req('/api/v1/main/flows', {
    method: 'POST',
    headers: { ...adminAuth, 'content-type': 'application/x-yaml' },
    body: yamlBody
  });
  if (r.status === 422 || r.status === 409) {
    r = await req(`/api/v1/main/flows/${ns}/${id}`, {
      method: 'PUT',
      headers: { ...adminAuth, 'content-type': 'application/x-yaml' },
      body: yamlBody
    });
  }
  assert.ok([200, 201].includes(r.status), `Failed to upsert ${ns}/${id}: ${r.status} ${r.text}`);
}

await upsertFlow('team-a', 'hello_a', flowA);
await upsertFlow('team-b', 'hello_b', flowB);
console.log('✓ 4. Created real Kestra flows team-a/hello_a and team-b/hello_b');

// 5. Set real KV values in team-a and team-b
const kvA = await req('/api/v1/main/namespaces/team-a/kv/api_env', {
  method: 'PUT',
  headers: { ...adminAuth, 'content-type': 'text/plain' },
  body: '"staging-a"'
});
assert.ok([200, 201, 204].includes(kvA.status), `KV A failed: ${kvA.status} ${kvA.text}`);

const kvB = await req('/api/v1/main/namespaces/team-b/kv/payroll_key', {
  method: 'PUT',
  headers: { ...adminAuth, 'content-type': 'text/plain' },
  body: '"secret-b"'
});
assert.ok([200, 201, 204].includes(kvB.status), `KV B failed: ${kvB.status} ${kvB.text}`);
console.log('✓ 5. Created real Kestra KV entries in team-a and team-b');

// 6. Provision RBAC users, group, bindings, and scoped API key
const rolesRes = await req('/gw-admin/api/roles', { headers: adminAuth });
const roleId = (name) => rolesRes.json.results.find((r) => r.name === name).id;

async function ensureUser(email, displayName, password) {
  const list = await req('/gw-admin/api/users', { headers: adminAuth });
  const existing = list.json.results.find((u) => u.email === email);
  if (existing) return existing;
  const created = await req('/gw-admin/api/users', {
    method: 'POST',
    headers: { ...adminAuth, 'content-type': 'application/json' },
    body: JSON.stringify({ email, displayName, password })
  });
  assert.equal(created.status, 201, `Create user ${email} failed: ${created.text}`);
  return created.json;
}

const alice = await ensureUser('alice@e2e.local', 'Alice Viewer', 'Password123!');
const bob = await ensureUser('bob@e2e.local', 'Bob Operator', 'Password123!');
const carol = await ensureUser('carol@e2e.local', 'Carol Dev', 'Password123!');

// Group for Bob
const groupsList = await req('/gw-admin/api/groups', { headers: adminAuth });
let teamAOps = groupsList.json.results.find((g) => g.name === 'team-a-operators');
if (!teamAOps) {
  const gRes = await req('/gw-admin/api/groups', {
    method: 'POST',
    headers: { ...adminAuth, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'team-a-operators', description: 'Team A Ops' })
  });
  assert.equal(gRes.status, 201);
  teamAOps = gRes.json;
}
await req(`/gw-admin/api/groups/${teamAOps.id}/members/${bob.id}`, {
  method: 'POST',
  headers: { ...adminAuth, 'content-type': 'application/json' },
  body: '{}'
});

async function ensureBinding(subjectType, subjectId, rName, namespacePattern) {
  const r = await req('/gw-admin/api/bindings', {
    method: 'POST',
    headers: { ...adminAuth, 'content-type': 'application/json' },
    body: JSON.stringify({ subjectType, subjectId, roleId: roleId(rName), namespacePattern })
  });
  assert.ok([201, 409].includes(r.status), `Bind failed: ${r.status} ${r.text}`);
}

await ensureBinding('user', alice.id, 'viewer', 'team-a.*');
await ensureBinding('group', teamAOps.id, 'operator', 'team-a.*');
await ensureBinding('user', carol.id, 'developer', 'team-a.*');

const aliceLogin = await req('/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'alice@e2e.local', password: 'Password123!' })
});
const aliceAuth = { authorization: `Bearer ${aliceLogin.json.token}` };

const carolLogin = await req('/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'carol@e2e.local', password: 'Password123!' })
});
const carolAuth = { authorization: `Bearer ${carolLogin.json.token}` };

const bobTokenRes = await req('/gw-admin/api/tokens', {
  method: 'POST',
  headers: { ...adminAuth, 'content-type': 'application/json' },
  body: JSON.stringify({ userId: bob.id, name: `e2e-bob-${Date.now()}` })
});
assert.equal(bobTokenRes.status, 201);
const bobAuth = { authorization: `Bearer ${bobTokenRes.json.rawToken}` };
console.log('✓ 6. Provisioned viewer (Alice), group-bound operator + API key (Bob), developer (Carol)');

// 7. Viewer checks against LIVE Kestra
const vFlowA = await req('/api/v1/main/flows/team-a/hello_a', { headers: aliceAuth });
assert.equal(vFlowA.status, 200, `Viewer should read team-a flow: ${vFlowA.status} ${vFlowA.text}`);

const vFlowB = await req('/api/v1/main/flows/team-b/hello_b', { headers: aliceAuth });
assert.equal(vFlowB.status, 403, 'Viewer must be denied team-b flow');

const vSearch = await req('/api/v1/main/flows/search', { headers: aliceAuth });
assert.equal(vSearch.status, 200);
assert.ok(vSearch.json.results.some((f) => f.namespace === 'team-a' && f.id === 'hello_a'), 'Viewer should see hello_a');
assert.ok(!vSearch.json.results.some((f) => f.namespace === 'team-b'), 'Viewer must NOT see team-b in search');

const vExecDenied = await req('/api/v1/main/executions/team-a/hello_a', { method: 'POST', headers: aliceAuth });
assert.equal(vExecDenied.status, 403, 'Viewer must be denied executing flow');

const vKvDenied = await req('/api/v1/main/namespaces/team-a/kv/api_env', { headers: aliceAuth });
assert.equal(vKvDenied.status, 403, 'Viewer must be denied KV read');
console.log('✓ 7. Viewer namespace isolation & search filtering verified against live Kestra');

// 8. Operator triggers REAL execution in team-a via API token & Superadmin triggers team-b
const execARes = await req('/api/v1/main/executions/team-a/hello_a', { method: 'POST', headers: bobAuth });
assert.equal(execARes.status, 200, `Operator should trigger team-a flow: ${execARes.status} ${execARes.text}`);
const execAId = execARes.json.id;
assert.ok(execAId, 'Expected real Kestra execution ID for team-a');

const execBRes = await req('/api/v1/main/executions/team-b/hello_b', { method: 'POST', headers: adminAuth });
assert.equal(execBRes.status, 200, `Admin should trigger team-b flow: ${execBRes.status} ${execBRes.text}`);
const execBId = execBRes.json.id;

// Operator can read/logs execA, CANNOT read/logs/kill execB
const bobReadA = await req(`/api/v1/main/executions/${execAId}`, { headers: bobAuth });
assert.equal(bobReadA.status, 200);

const bobLogsA = await req(`/api/v1/main/logs/${execAId}`, { headers: bobAuth });
assert.equal(bobLogsA.status, 200);

const bobReadB = await req(`/api/v1/main/executions/${execBId}`, { headers: bobAuth });
assert.equal(bobReadB.status, 403, 'Operator must be denied reading team-b execution by ID');

const bobKillB = await req(`/api/v1/main/executions/${execBId}/actions/kill`, { method: 'DELETE', headers: bobAuth });
assert.equal(bobKillB.status, 403, 'Operator must be denied killing team-b execution');

// Operator execution search strips team-b
const bobExecSearch = await req('/api/v1/main/executions/search?size=50&sort=state.startDate:desc', { headers: bobAuth });
assert.equal(bobExecSearch.status, 200);
assert.ok(bobExecSearch.json.results.some((e) => e.id === execAId), 'Operator should see execA');
assert.ok(!bobExecSearch.json.results.some((e) => e.namespace === 'team-b'), 'Operator must NOT see team-b executions');

// Operator denied editing flows
const bobEditDenied = await req('/api/v1/main/flows/team-a/hello_a', {
  method: 'PUT',
  headers: { ...bobAuth, 'content-type': 'application/x-yaml' },
  body: flowA
});
assert.equal(bobEditDenied.status, 403);
console.log(`✓ 8. Operator live execution (${execAId}) + ID-based RBAC isolation verified`);

// 9. Developer KV, global KV filter, YAML spoofing, and dangerous endpoint locks
const carolKvA = await req('/api/v1/main/namespaces/team-a/kv/api_env', { headers: carolAuth });
assert.equal(carolKvA.status, 200, `Developer should read team-a KV: ${carolKvA.status} ${carolKvA.text}`);

const carolKvB = await req('/api/v1/main/namespaces/team-b/kv/payroll_key', { headers: carolAuth });
assert.equal(carolKvB.status, 403, 'Developer must be denied team-b KV');

const carolGlobalKv = await req('/api/v1/main/kv', { headers: carolAuth });
assert.equal(carolGlobalKv.status, 200, `Global KV search failed: ${carolGlobalKv.status} ${carolGlobalKv.text}`);
assert.ok(carolGlobalKv.json.results.some((k) => k.namespace === 'team-a' && k.key === 'api_env'));
assert.ok(!carolGlobalKv.json.results.some((k) => k.namespace === 'team-b'), 'Global /kv must strip team-b');

// YAML spoofing blocked
const spoofPut = await req('/api/v1/main/flows/team-a/hello_a', {
  method: 'PUT',
  headers: { ...carolAuth, 'content-type': 'application/x-yaml' },
  body: flowB
});
assert.equal(spoofPut.status, 400, 'Spoofed namespace in PUT YAML must be rejected with 400');

// Locked internal Kestra endpoints
const basicAuthMut = await req('/api/v1/main/basicAuth', {
  method: 'POST',
  headers: { ...adminAuth, 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'hacked@evil.com', password: 'Password123!' })
});
assert.equal(basicAuthMut.status, 403, 'Mutating Kestra basicAuth must ALWAYS be blocked');

const pluginInstall = await req('/api/v1/plugins/install', {
  method: 'POST',
  headers: { ...carolAuth, 'content-type': 'application/json' },
  body: JSON.stringify(['io.kestra.plugin:plugin-script-shell:LATEST'])
});
assert.equal(pluginInstall.status, 403, 'Non-admin plugin install must be blocked');
console.log('✓ 9. Developer KV filtering, anti-spoofing, and locked system routes verified');

// 10. Audit logs captured denials
const audit = await req('/gw-admin/api/audit-logs?decision=DENY&limit=50', { headers: adminAuth });
assert.equal(audit.status, 200);
assert.ok(audit.json.total >= 6, `Expected >= 6 DENY audit logs, got ${audit.json.total}`);
console.log(`✓ 10. Audit log recorded ${audit.json.total} DENY events`);

console.log('\nALL LIVE END-TO-END TESTS PASSED!');
