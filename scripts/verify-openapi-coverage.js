import yaml from 'js-yaml';
import { loadConfig } from '../src/config.js';
import { matchPolicy } from '../src/rbac/policyTable.js';

const config = loadConfig();
const basicAuth = `Basic ${Buffer.from(`${config.kestraBasicUser}:${config.kestraBasicPass}`).toString('base64')}`;

const candidates = [
  `${config.kestraUrl}/swagger/kestra.yml`,
  `${config.kestraUrl}/openapi.yml`,
  `${config.kestraUrl}/v3/api-docs`
];

async function fetchSpec() {
  for (const url of candidates) {
    try {
      const res = await fetch(url, { headers: { authorization: basicAuth } });
      if (res.ok) {
        const text = await res.text();
        return { url, spec: text.trim().startsWith('{') ? JSON.parse(text) : yaml.load(text) };
      }
    } catch {
      // try next
    }
  }
  throw new Error(`Could not fetch Kestra OpenAPI spec from: ${candidates.join(', ')}`);
}

function samplePath(openApiPath) {
  return openApiPath
    .replace(/\{tenant\}/g, 'main')
    .replace(/\{namespace\}/g, 'sample.ns')
    .replace(/\{[^}]+\}/g, 'sample-id');
}

const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete']);

const { url, spec } = await fetchSpec();
const paths = spec?.paths || {};

let total = 0;
let covered = 0;
const uncovered = [];

for (const [openApiPath, ops] of Object.entries(paths)) {
  if (!openApiPath.startsWith('/api/v1/')) continue;
  const testPath = samplePath(openApiPath);

  for (const method of Object.keys(ops || {})) {
    if (!HTTP_METHODS.has(method.toLowerCase())) continue;
    total += 1;
    const matched = matchPolicy(method.toUpperCase(), testPath);
    if (matched) {
      covered += 1;
    } else {
      uncovered.push(`${method.toUpperCase()} ${openApiPath}`);
    }
  }
}

console.log(`Checked OpenAPI spec: ${url}`);
console.log(`Policy coverage: ${covered}/${total} API operations`);

if (uncovered.length > 0) {
  console.log('\nUncovered (fail-closed -> 403) endpoints:');
  for (const line of uncovered) {
    console.log(`  - ${line}`);
  }
  process.exit(1);
}
