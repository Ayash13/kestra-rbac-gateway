import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { isValidNamespacePattern, matchNamespace } from '../src/rbac/namespaceMatcher.js';
import { can, canAllNamespaces } from '../src/rbac/evaluator.js';
import { matchPolicy, normalizeKestraApiPath } from '../src/rbac/policyTable.js';
import { generateUiBridgeScript } from '../src/proxy/uiBridge.js';

describe('namespaceMatcher', () => {
  it('validates namespace patterns strictly', () => {
    expect(isValidNamespacePattern('*')).toBe(true);
    expect(isValidNamespacePattern('team-a')).toBe(true);
    expect(isValidNamespacePattern('team_a.etl')).toBe(true);
    expect(isValidNamespacePattern('team-a.*')).toBe(true);
    expect(isValidNamespacePattern('a.b.c.*')).toBe(true);

    expect(isValidNamespacePattern('')).toBe(false);
    expect(isValidNamespacePattern('team..a')).toBe(false);
    expect(isValidNamespacePattern('team.*.*')).toBe(false);
    expect(isValidNamespacePattern('team a')).toBe(false);
    expect(isValidNamespacePattern('../etc')).toBe(false);
  });

  it('matches exact, wildcard prefix, and global patterns accurately', () => {
    expect(matchNamespace('*', 'anything.here')).toBe(true);
    expect(matchNamespace('marketing', 'marketing')).toBe(true);
    expect(matchNamespace('marketing', 'marketing.ads')).toBe(false);

    expect(matchNamespace('marketing.*', 'marketing')).toBe(true);
    expect(matchNamespace('marketing.*', 'marketing.ads')).toBe(true);
    expect(matchNamespace('marketing.*', 'marketing.ads.eu')).toBe(true);
    expect(matchNamespace('marketing.*', 'marketing2')).toBe(false);
    expect(matchNamespace('marketing.*', 'other.marketing')).toBe(false);
  });
});

describe('evaluator', () => {
  const principal = {
    type: 'user',
    userId: 2,
    email: 'alice@example.com',
    isSuperadmin: false,
    bindings: [
      {
        roleName: 'viewer',
        namespacePattern: 'data.*',
        permissions: new Set(['FLOWS:READ', 'EXECUTIONS:READ'])
      },
      {
        roleName: 'operator',
        namespacePattern: 'data.etl',
        permissions: new Set(['FLOWS:READ', 'EXECUTIONS:READ', 'EXECUTIONS:CREATE'])
      }
    ]
  };

  it('evaluates combined bindings across namespaces', () => {
    expect(can(principal, 'FLOWS', 'READ', 'data.analytics').allowed).toBe(true);
    expect(can(principal, 'EXECUTIONS', 'CREATE', 'data.etl').allowed).toBe(true);
    expect(can(principal, 'EXECUTIONS', 'CREATE', 'data.analytics').allowed).toBe(false);
    expect(can(principal, 'FLOWS', 'UPDATE', 'data.etl').allowed).toBe(false);
    expect(can(principal, 'FLOWS', 'READ', '*').allowed).toBe(false);
    expect(can(principal, 'FLOWS', 'READ', null).allowed).toBe(true);
  });

  it('checks all namespaces atomically', () => {
    expect(canAllNamespaces(principal, 'FLOWS', 'READ', ['data.a', 'data.b']).allowed).toBe(true);
    const denied = canAllNamespaces(principal, 'FLOWS', 'READ', ['data.a', 'finance.a']);
    expect(denied.allowed).toBe(false);
    expect(denied.deniedNamespace).toBe('finance.a');
  });

  it('allows superadmin on everything', () => {
    const admin = { isSuperadmin: true, bindings: [] };
    expect(can(admin, 'KV_STORE', 'DELETE', 'secret.ns').allowed).toBe(true);
    expect(can(admin, 'GATEWAY_ADMIN', 'DELETE', '*').allowed).toBe(true);
  });
});

describe('policyTable', () => {
  it('normalizes only configured tenant prefix "main"', () => {
    expect(normalizeKestraApiPath('/api/v1/main/flows/search')).toEqual({
      normalizedPath: '/api/v1/flows/search',
      tenantPrefix: '/api/v1/main'
    });
    expect(normalizeKestraApiPath('/api/v1/other-tenant/flows/search')).toEqual({
      normalizedPath: '/api/v1/other-tenant/flows/search',
      tenantPrefix: '/api/v1'
    });
  });

  it('matches core Kestra OSS routes and fails closed on unknown routes', () => {
    const flowGet = matchPolicy('GET', '/api/v1/main/flows/team-a/my-flow');
    expect(flowGet?.rule.resource).toBe('FLOWS');
    expect(flowGet?.rule.action).toBe('READ');
    expect(flowGet?.params).toEqual({ namespace: 'team-a', id: 'my-flow' });

    const kvPut = matchPolicy('PUT', '/api/v1/main/namespaces/team-a/kv/api_key');
    expect(kvPut?.rule.resource).toBe('KV_STORE');
    expect(kvPut?.rule.anyAction).toEqual(['CREATE', 'UPDATE']);
    expect(kvPut?.params).toEqual({ namespace: 'team-a' });

    const sseFollow = matchPolicy('GET', '/api/v1/main/executions/abc123/follow');
    expect(sseFollow?.rule.sse).toBe(true);
    expect(sseFollow?.rule.scope).toBe('execution_lookup');

    // Fail closed on arbitrary unknown tenant or unknown route
    expect(matchPolicy('GET', '/api/v1/other-tenant/flows/search')).toBeNull();
    expect(matchPolicy('POST', '/api/v1/main/unmapped-endpoint')).toBeNull();
  });
});

describe('uiBridge & uiKit', () => {
  it('serves syntactically valid browser JavaScript', () => {
    const bridge = generateUiBridgeScript();
    const kit = fs.readFileSync(new URL('../src/public/assets/ui-kit.js', import.meta.url), 'utf8');
    expect(() => new Function(bridge)).not.toThrow();
    expect(() => new Function(kit)).not.toThrow();
  });
});
