/**
 * Normalizes Kestra OSS API paths.
 * Kestra 0.23+ / 2.x routes tenant resources under /api/v1/main/... while instance-level
 * routes live under /api/v1/... We normalize ONLY the configured tenant prefix
 * (default: "main") so arbitrary unknown tenant segments fail closed.
 */
export function normalizeKestraApiPath(rawPathname, tenant = 'main') {
  let pathname = rawPathname || '/';
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }

  const tenantPrefix = `/api/v1/${tenant}/`;
  if (pathname.startsWith(tenantPrefix)) {
    return {
      normalizedPath: `/api/v1/${pathname.slice(tenantPrefix.length)}`,
      tenantPrefix: `/api/v1/${tenant}`
    };
  }

  return {
    normalizedPath: pathname,
    tenantPrefix: '/api/v1'
  };
}

/**
 * Compiles a route pattern like "/api/v1/flows/:namespace/:id" into a RegExp.
 * Supports `:param` (single segment) and `**` (rest of path).
 */
function compilePattern(pattern) {
  const paramNames = [];
  const escaped = pattern
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\\\*\\\*/g, '(?:.*)')
    .replace(/:([a-zA-Z0-9_]+)/g, (_m, name) => {
      paramNames.push(name);
      return '([^/]+)';
    });

  return {
    regex: new RegExp(`^${escaped}$`),
    paramNames
  };
}

function rule(methods, pattern, spec) {
  const methodList = Array.isArray(methods) ? methods : [methods];
  const { regex, paramNames } = compilePattern(pattern);
  return {
    methods: new Set(methodList.map((m) => m.toUpperCase())),
    pattern,
    regex,
    paramNames,
    ...spec
  };
}

export const POLICY_RULES = [
  // --- Blocked Kestra Internal Auth Endpoints (Gateway Owns Authentication) ---
  rule('POST', '/api/v1/login', {
    deny: true,
    resource: 'SYSTEM',
    action: 'UPDATE',
    reason: 'Direct Kestra login is disabled; authenticate via /auth/login'
  }),
  rule('POST', '/api/v1/logout', {
    deny: true,
    resource: 'SYSTEM',
    action: 'UPDATE',
    reason: 'Direct Kestra logout is disabled; sign out via /auth/logout'
  }),
  rule('POST', '/api/v1/basicAuth', {
    deny: true,
    resource: 'SYSTEM',
    action: 'UPDATE',
    reason: 'Mutating upstream Kestra Basic Auth credentials is blocked by gateway'
  }),

  // --- Instance / UI Bootstrap / Metadata ---
  rule('GET', '/api/v1/configs', { authOnly: true, resource: 'SYSTEM', action: 'READ' }),
  rule('GET', '/api/v1/configs/login', { authOnly: true, resource: 'SYSTEM', action: 'READ' }),
  rule('GET', '/api/v1/banners', { authOnly: true, resource: 'SYSTEM', action: 'READ' }),
  rule('GET', '/api/v1/license-info', { authOnly: true, resource: 'SYSTEM', action: 'READ' }),
  rule('GET', '/api/v1/basicAuthValidationErrors', { authOnly: true, resource: 'SYSTEM', action: 'READ' }),
  rule('GET', '/api/v1/misc/basicAuthValidationErrors', { authOnly: true, resource: 'SYSTEM', action: 'READ' }),
  rule('GET', '/api/v1/pebble/filters', { resource: 'PLUGINS', action: 'READ', scope: 'any' }),
  rule('GET', '/api/v1/pebble/functions', { resource: 'PLUGINS', action: 'READ', scope: 'any' }),
  rule('GET', '/api/v1/plugins', { resource: 'PLUGINS', action: 'READ', scope: 'any' }),
  rule('GET', '/api/v1/plugins/**', { resource: 'PLUGINS', action: 'READ', scope: 'any' }),
  rule('POST', '/api/v1/plugins/pluginUiManifest', { resource: 'PLUGINS', action: 'READ', scope: 'any' }),
  rule('POST', '/api/v1/plugins/auto-install/detect', { resource: 'PLUGINS', action: 'READ', scope: 'any' }),
  rule('POST', '/api/v1/plugins/install', { resource: 'GATEWAY_ADMIN', action: 'UPDATE', scope: 'global' }),
  rule('GET', '/api/v1/blueprints', { resource: 'BLUEPRINTS', action: 'READ', scope: 'any' }),
  rule('GET', '/api/v1/blueprints/**', { resource: 'BLUEPRINTS', action: 'READ', scope: 'any' }),
  rule('POST', '/api/v1/blueprints/**', { resource: 'BLUEPRINTS', action: 'CREATE', scope: 'global' }),
  rule('PUT', '/api/v1/blueprints/**', { resource: 'BLUEPRINTS', action: 'UPDATE', scope: 'global' }),
  rule('DELETE', '/api/v1/blueprints/**', { resource: 'BLUEPRINTS', action: 'DELETE', scope: 'global' }),
  rule('GET', '/api/v1/misc/usages', { resource: 'GATEWAY_ADMIN', action: 'READ', scope: 'global' }),
  rule('GET', '/api/v1/usages/all', { resource: 'GATEWAY_ADMIN', action: 'READ', scope: 'global' }),
  rule('GET', '/api/v1/cluster/metrics/:serviceType', { resource: 'GATEWAY_ADMIN', action: 'READ', scope: 'global' }),
  rule('GET', '/api/v1/cluster/services/:id', { resource: 'GATEWAY_ADMIN', action: 'READ', scope: 'global' }),

  // --- AI Copilot (Kestra 2.x) ---
  rule('GET', '/api/v1/ai/providers', { resource: 'AI', action: 'READ', scope: 'any' }),
  rule('POST', '/api/v1/ai/generate/flow', { resource: 'AI', action: 'CREATE', scope: 'any' }),
  rule('POST', '/api/v1/ai/threads', { resource: 'AI', action: 'CREATE', scope: 'any' }),
  rule('GET', '/api/v1/ai/threads/:threadId', { resource: 'AI', action: 'READ', scope: 'any' }),
  rule('POST', '/api/v1/ai/threads/:threadId/chat', { resource: 'AI', action: 'CREATE', scope: 'any' }),
  rule('POST', '/api/v1/ai/threads/:threadId/confirm', { resource: 'AI', action: 'CREATE', scope: 'any' }),

  // --- MCP Servers (Kestra 2.x) ---
  rule('GET', '/api/v1/mcp-servers', { resource: 'MCP', action: 'READ', scope: 'global' }),
  rule('POST', '/api/v1/mcp-servers', { resource: 'MCP', action: 'CREATE', scope: 'global' }),
  rule('GET', '/api/v1/mcp-servers/:id', { resource: 'MCP', action: 'READ', scope: 'global' }),
  rule('GET', '/api/v1/mcp-servers/:id/tools', { resource: 'MCP', action: 'READ', scope: 'global' }),
  rule('PUT', '/api/v1/mcp-servers/:id', { resource: 'MCP', action: 'UPDATE', scope: 'global' }),
  rule('PATCH', '/api/v1/mcp-servers/:id/toggle', { resource: 'MCP', action: 'UPDATE', scope: 'global' }),
  rule('DELETE', '/api/v1/mcp-servers/:id', { resource: 'MCP', action: 'DELETE', scope: 'global' }),
  rule('GET', '/api/v1/mcp/:id', { resource: 'MCP', action: 'READ', scope: 'global' }),
  rule('POST', '/api/v1/mcp/:id', { resource: 'MCP', action: 'UPDATE', scope: 'global' }),
  rule('DELETE', '/api/v1/mcp/:id', { resource: 'MCP', action: 'DELETE', scope: 'global' }),

  // --- Expressions ---
  rule('POST', '/api/v1/expressions/render', { resource: 'FLOWS', action: 'READ', scope: 'any' }),

  // --- Flows ---
  rule('GET', '/api/v1/flows', { resource: 'FLOWS', action: 'READ', scope: 'filter_response', filterType: 'paged_namespace' }),
  rule('GET', '/api/v1/flows/search', { resource: 'FLOWS', action: 'READ', scope: 'filter_response', filterType: 'paged_namespace' }),
  rule('GET', '/api/v1/flows/source', { resource: 'FLOWS', action: 'READ', scope: 'filter_response', filterType: 'paged_namespace' }),
  rule('GET', '/api/v1/flows/distinct-namespaces', { resource: 'FLOWS', action: 'READ', scope: 'filter_response', filterType: 'string_namespaces' }),
  rule('POST', '/api/v1/flows/validate', { resource: 'FLOWS', action: 'READ', scope: 'yaml_multi' }),
  rule('POST', '/api/v1/flows/validate/task', { resource: 'FLOWS', action: 'READ', scope: 'any' }),
  rule('POST', '/api/v1/flows/validate/trigger', { resource: 'FLOWS', action: 'READ', scope: 'any' }),
  rule('POST', '/api/v1/flows/expressions', { resource: 'FLOWS', action: 'READ', scope: 'any' }),
  rule('POST', '/api/v1/flows/graph', { resource: 'FLOWS', action: 'READ', scope: 'yaml_single' }),
  rule('POST', '/api/v1/flows/source/replace/preview', { resource: 'FLOWS', action: 'READ', scope: 'json_namespace_or_global' }),
  rule('POST', '/api/v1/flows/source/replace/line', { resource: 'FLOWS', action: 'UPDATE', scope: 'json_namespace_or_global' }),
  rule('POST', '/api/v1/flows/source/replace/apply', { resource: 'FLOWS', action: 'UPDATE', scope: 'json_namespace_or_global' }),
  rule('POST', '/api/v1/flows/bulk', { resource: 'FLOWS', action: 'CREATE', alsoRequire: ['UPDATE'], scope: 'yaml_multi' }),
  rule('POST', '/api/v1/flows/import', { resource: 'FLOWS', action: 'CREATE', alsoRequire: ['UPDATE'], scope: 'import_payload' }),
  rule('GET', '/api/v1/flows/export/by-query', { resource: 'FLOWS', action: 'READ', scope: 'query_or_zip_filter' }),
  rule('POST', '/api/v1/flows/export/by-ids', { resource: 'FLOWS', action: 'READ', scope: 'body_id_list' }),
  rule('POST', '/api/v1/flows/enable/by-ids', { resource: 'FLOWS', action: 'UPDATE', scope: 'body_id_list' }),
  rule('POST', '/api/v1/flows/disable/by-ids', { resource: 'FLOWS', action: 'UPDATE', scope: 'body_id_list' }),
  rule('DELETE', '/api/v1/flows/delete/by-ids', { resource: 'FLOWS', action: 'DELETE', scope: 'body_id_list' }),
  rule('POST', '/api/v1/flows/enable/by-query', { resource: 'FLOWS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/flows/disable/by-query', { resource: 'FLOWS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('DELETE', '/api/v1/flows/delete/by-query', { resource: 'FLOWS', action: 'DELETE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/flows', { resource: 'FLOWS', action: 'CREATE', scope: 'yaml_single' }),
  rule('POST', '/api/v1/flows/:namespace', { resource: 'FLOWS', action: 'CREATE', scope: 'path_and_yaml_multi' }),
  rule('PUT', '/api/v1/flows/:namespace', { resource: 'FLOWS', action: 'UPDATE', scope: 'path_and_yaml_multi' }),
  rule('GET', '/api/v1/flows/:namespace', { resource: 'FLOWS', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/flows/:namespace/:id', { resource: 'FLOWS', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/flows/:namespace/:id/**', { resource: 'FLOWS', action: 'READ', scope: 'path' }),
  rule('PUT', '/api/v1/flows/:namespace/:id', { resource: 'FLOWS', action: 'UPDATE', scope: 'path_and_yaml_single' }),
  rule('PATCH', '/api/v1/flows/:namespace/:id/**', { resource: 'FLOWS', action: 'UPDATE', scope: 'path' }),
  rule('DELETE', '/api/v1/flows/:namespace/:id/revisions', { resource: 'FLOWS', action: 'DELETE', scope: 'path' }),
  rule('DELETE', '/api/v1/flows/:namespace/:id', { resource: 'FLOWS', action: 'DELETE', scope: 'path' }),

  // --- Executions & Concurrency Limits & Outputs ---
  rule('GET', '/api/v1/executions', { resource: 'EXECUTIONS', action: 'READ', scope: 'filter_response', filterType: 'paged_namespace' }),
  rule('GET', '/api/v1/executions/search', { resource: 'EXECUTIONS', action: 'READ', scope: 'filter_response', filterType: 'paged_namespace' }),
  rule('GET', '/api/v1/executions/export/by-query/csv', { resource: 'EXECUTIONS', action: 'READ', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/executions/latest', { resource: 'EXECUTIONS', action: 'READ', scope: 'body_id_list' }),
  rule(['GET', 'POST', 'PUT'], '/api/v1/executions/webhook/:namespace/:flowId/:key', { resource: 'EXECUTIONS', action: 'CREATE', scope: 'path' }),
  rule(['GET', 'POST', 'PUT'], '/api/v1/executions/webhook/:namespace/:flowId/:key/**', { resource: 'EXECUTIONS', action: 'CREATE', scope: 'path' }),
  rule('POST', '/api/v1/executions/trigger/:namespace/:flowId', { resource: 'EXECUTIONS', action: 'CREATE', scope: 'path' }),
  rule('GET', '/api/v1/executions/flows/:namespace/:flowId', { resource: 'EXECUTIONS', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/executions/namespaces/:namespace/flows', { resource: 'EXECUTIONS', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/executions/namespaces/:namespace/flows/:flowId', { resource: 'EXECUTIONS', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/executions/namespaces/:namespace/flows/:flowId/average-duration', { resource: 'EXECUTIONS', action: 'READ', scope: 'path' }),
  rule(['POST', 'DELETE'], '/api/v1/executions/kill/by-ids', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'body_execution_ids' }),
  rule('POST', '/api/v1/executions/resume/by-ids', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'body_execution_ids' }),
  rule('POST', '/api/v1/executions/pause/by-ids', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'body_execution_ids' }),
  rule('POST', '/api/v1/executions/restart/by-ids', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'body_execution_ids' }),
  rule('POST', '/api/v1/executions/replay/by-ids', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'body_execution_ids' }),
  rule('POST', '/api/v1/executions/labels/by-ids', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'body_execution_ids' }),
  rule('POST', '/api/v1/executions/unqueue/by-ids', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'body_execution_ids' }),
  rule('POST', '/api/v1/executions/force-run/by-ids', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'body_execution_ids' }),
  rule('DELETE', '/api/v1/executions/by-ids', { resource: 'EXECUTIONS', action: 'DELETE', scope: 'body_execution_ids' }),
  rule(['POST', 'DELETE'], '/api/v1/executions/kill/by-query', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/executions/resume/by-query', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/executions/pause/by-query', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/executions/restart/by-query', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/executions/replay/by-query', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/executions/labels/by-query', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/executions/unqueue/by-query', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/executions/force-run/by-query', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('DELETE', '/api/v1/executions/by-query', { resource: 'EXECUTIONS', action: 'DELETE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/executions/:namespace/:flowId/validate', { resource: 'EXECUTIONS', action: 'CREATE', scope: 'path' }),
  rule('GET', '/api/v1/executions/:executionId/follow', { resource: 'EXECUTIONS', action: 'READ', scope: 'execution_lookup', sse: true }),
  rule('GET', '/api/v1/executions/:executionId/follow-dependencies', { resource: 'EXECUTIONS', action: 'READ', scope: 'execution_lookup', sse: true }),
  rule('GET', '/api/v1/executions/:executionId/graph', { resource: 'EXECUTIONS', action: 'READ', scope: 'execution_lookup' }),
  rule('GET', '/api/v1/executions/:executionId/flow', { resource: 'EXECUTIONS', action: 'READ', scope: 'execution_lookup' }),
  rule('GET', '/api/v1/executions/:executionId/dependencies', { resource: 'EXECUTIONS', action: 'READ', scope: 'execution_lookup' }),
  rule('GET', '/api/v1/executions/:executionId/file', { resource: 'EXECUTIONS', action: 'READ', scope: 'execution_lookup' }),
  rule('GET', '/api/v1/executions/:executionId/file/**', { resource: 'EXECUTIONS', action: 'READ', scope: 'execution_lookup' }),
  rule('POST', '/api/v1/executions/:executionId/eval/:taskRunId', { resource: 'EXECUTIONS', action: 'READ', scope: 'execution_lookup' }),
  rule('POST', '/api/v1/executions/:executionId/actions/eval', { resource: 'EXECUTIONS', action: 'READ', scope: 'execution_lookup' }),
  rule('POST', '/api/v1/executions/:executionId/actions/eval/:taskRunId', { resource: 'EXECUTIONS', action: 'READ', scope: 'execution_lookup' }),
  rule(['POST', 'DELETE'], '/api/v1/executions/:executionId/actions/**', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'execution_lookup' }),
  rule('POST', '/api/v1/executions/:executionId/pause', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'execution_lookup' }),
  rule('POST', '/api/v1/executions/:executionId/resume', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'execution_lookup' }),
  rule('POST', '/api/v1/executions/:executionId/resume/validate', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'execution_lookup' }),
  rule(['POST', 'DELETE'], '/api/v1/executions/:executionId/kill', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'execution_lookup' }),
  rule('POST', '/api/v1/executions/:executionId/restart', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'execution_lookup' }),
  rule('POST', '/api/v1/executions/:executionId/replay', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'execution_lookup' }),
  rule(['POST', 'PUT'], '/api/v1/executions/:executionId/state', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'execution_lookup' }),
  rule('POST', '/api/v1/executions/:executionId/change-state', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'execution_lookup' }),
  rule('POST', '/api/v1/executions/:executionId/labels', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'execution_lookup' }),
  rule('POST', '/api/v1/executions/:executionId/force-run', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'execution_lookup' }),
  rule('POST', '/api/v1/executions/:executionId/unqueue', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'execution_lookup' }),
  rule('POST', '/api/v1/executions/:namespace/:flowId', { resource: 'EXECUTIONS', action: 'CREATE', scope: 'path' }),
  rule('GET', '/api/v1/executions/:executionId', { resource: 'EXECUTIONS', action: 'READ', scope: 'execution_lookup' }),
  rule('DELETE', '/api/v1/executions/:executionId', { resource: 'EXECUTIONS', action: 'DELETE', scope: 'execution_lookup' }),

  // --- Outputs (Kestra 2.x) ---
  rule('GET', '/api/v1/outputs/executions/:executionId', { resource: 'EXECUTIONS', action: 'READ', scope: 'execution_lookup' }),
  rule('GET', '/api/v1/outputs/tasks/:executionId', { resource: 'EXECUTIONS', action: 'READ', scope: 'execution_lookup' }),
  rule('GET', '/api/v1/outputs/tasks/:executionId/:taskRunId', { resource: 'EXECUTIONS', action: 'READ', scope: 'execution_lookup' }),

  // --- Concurrency Limits (Kestra 2.x) ---
  rule('GET', '/api/v1/concurrency-limit/search', { resource: 'EXECUTIONS', action: 'READ', scope: 'filter_response', filterType: 'paged_namespace' }),
  rule('GET', '/api/v1/concurrency-limit/:namespace/:flowId', { resource: 'EXECUTIONS', action: 'READ', scope: 'path' }),
  rule('PUT', '/api/v1/concurrency-limit/:namespace/:flowId', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'path' }),
  rule('PUT', '/api/v1/concurrency-limit', { resource: 'EXECUTIONS', action: 'UPDATE', scope: 'json_namespace' }),

  // --- Triggers ---
  rule('GET', '/api/v1/triggers', { resource: 'TRIGGERS', action: 'READ', scope: 'filter_response', filterType: 'paged_namespace' }),
  rule('GET', '/api/v1/triggers/search', { resource: 'TRIGGERS', action: 'READ', scope: 'filter_response', filterType: 'paged_namespace' }),
  rule('GET', '/api/v1/triggers/export/by-query/csv', { resource: 'TRIGGERS', action: 'READ', scope: 'query_namespace_strict' }),
  rule('PUT', '/api/v1/triggers', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'json_namespace' }),
  rule('PUT', '/api/v1/triggers/set-disabled', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'json_namespace' }),
  rule('PUT', '/api/v1/triggers/backfill/create', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'json_namespace' }),
  rule('PUT', '/api/v1/triggers/backfill/pause', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'json_namespace' }),
  rule('PUT', '/api/v1/triggers/backfill/unpause', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'json_namespace' }),
  rule('POST', '/api/v1/triggers/backfill/delete', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'json_namespace' }),
  rule('POST', '/api/v1/triggers/unlock/by-triggers', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'body_id_list' }),
  rule('POST', '/api/v1/triggers/restart/by-triggers', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'body_id_list' }),
  rule('POST', '/api/v1/triggers/set-disabled/by-triggers', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'body_id_list' }),
  rule('POST', '/api/v1/triggers/backfill/pause/by-triggers', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'body_id_list' }),
  rule('POST', '/api/v1/triggers/backfill/unpause/by-triggers', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'body_id_list' }),
  rule('POST', '/api/v1/triggers/backfill/delete/by-triggers', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'body_id_list' }),
  rule('DELETE', '/api/v1/triggers/by-triggers', { resource: 'TRIGGERS', action: 'DELETE', scope: 'body_id_list' }),
  rule('DELETE', '/api/v1/triggers/delete/by-triggers', { resource: 'TRIGGERS', action: 'DELETE', scope: 'body_id_list' }),
  rule('POST', '/api/v1/triggers/unlock/by-query', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/triggers/restart/by-query', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/triggers/set-disabled/by-query', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/triggers/backfill/pause/by-query', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/triggers/backfill/unpause/by-query', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/triggers/backfill/delete/by-query', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'query_namespace_strict' }),
  rule('DELETE', '/api/v1/triggers/by-query', { resource: 'TRIGGERS', action: 'DELETE', scope: 'query_namespace_strict' }),
  rule('DELETE', '/api/v1/triggers/delete/by-query', { resource: 'TRIGGERS', action: 'DELETE', scope: 'query_namespace_strict' }),
  rule('POST', '/api/v1/triggers/:namespace/:flowId/:triggerId/unlock', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'path' }),
  rule('POST', '/api/v1/triggers/:namespace/:flowId/:triggerId/restart', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'path' }),
  rule('PUT', '/api/v1/triggers/:namespace/:flowId/:triggerId/backfill/**', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'path' }),
  rule('DELETE', '/api/v1/triggers/:namespace/:flowId/:triggerId/backfill', { resource: 'TRIGGERS', action: 'UPDATE', scope: 'path' }),
  rule('GET', '/api/v1/triggers/:namespace/:flowId', { resource: 'TRIGGERS', action: 'READ', scope: 'path' }),
  rule('DELETE', '/api/v1/triggers/:namespace/:flowId/:triggerId', { resource: 'TRIGGERS', action: 'DELETE', scope: 'path' }),

  // --- Namespaces, Namespace Files, Global KV & Secrets ---
  rule('GET', '/api/v1/kv', { resource: 'KV_STORE', action: 'READ', scope: 'filter_response', filterType: 'paged_namespace' }),
  rule('GET', '/api/v1/secrets', { resource: 'NAMESPACES', action: 'READ', scope: 'filter_response', filterType: 'paged_namespace' }),
  rule('GET', '/api/v1/namespaces', { resource: 'NAMESPACES', action: 'READ', scope: 'filter_response', filterType: 'namespaces' }),
  rule('GET', '/api/v1/namespaces/search', { resource: 'NAMESPACES', action: 'READ', scope: 'filter_response', filterType: 'namespaces' }),
  rule('POST', '/api/v1/namespaces/autocomplete', { resource: 'NAMESPACES', action: 'READ', scope: 'filter_response', filterType: 'namespaces' }),
  rule('POST', '/api/v1/namespaces', { resource: 'NAMESPACES', action: 'CREATE', scope: 'json_id' }),
  rule('GET', '/api/v1/namespaces/:namespace/files', { resource: 'NAMESPACE_FILES', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/namespaces/:namespace/files/**', { resource: 'NAMESPACE_FILES', action: 'READ', scope: 'path' }),
  rule('POST', '/api/v1/namespaces/:namespace/files', { resource: 'NAMESPACE_FILES', action: 'CREATE', scope: 'path' }),
  rule('POST', '/api/v1/namespaces/:namespace/files/**', { resource: 'NAMESPACE_FILES', action: 'CREATE', scope: 'path' }),
  rule('PUT', '/api/v1/namespaces/:namespace/files', { resource: 'NAMESPACE_FILES', action: 'UPDATE', scope: 'path' }),
  rule('PUT', '/api/v1/namespaces/:namespace/files/**', { resource: 'NAMESPACE_FILES', action: 'UPDATE', scope: 'path' }),
  rule('DELETE', '/api/v1/namespaces/:namespace/files', { resource: 'NAMESPACE_FILES', action: 'DELETE', scope: 'path' }),
  rule('DELETE', '/api/v1/namespaces/:namespace/files/**', { resource: 'NAMESPACE_FILES', action: 'DELETE', scope: 'path' }),
  rule('GET', '/api/v1/namespaces/:namespace/kv', { resource: 'KV_STORE', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/namespaces/:namespace/kv/**', { resource: 'KV_STORE', action: 'READ', scope: 'path' }),
  rule('PUT', '/api/v1/namespaces/:namespace/kv/**', { resource: 'KV_STORE', action: 'UPDATE', anyAction: ['CREATE', 'UPDATE'], scope: 'path' }),
  rule('DELETE', '/api/v1/namespaces/:namespace/kv', { resource: 'KV_STORE', action: 'DELETE', scope: 'path' }),
  rule('DELETE', '/api/v1/namespaces/:namespace/kv/**', { resource: 'KV_STORE', action: 'DELETE', scope: 'path' }),
  rule('GET', '/api/v1/namespaces/:namespace/dependencies', { resource: 'NAMESPACES', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/namespaces/:namespace/inherited-secrets', { resource: 'NAMESPACES', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/namespaces/:namespace/secrets', { resource: 'NAMESPACES', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/namespaces/:namespace', { resource: 'NAMESPACES', action: 'READ', scope: 'path' }),
  rule('PUT', '/api/v1/namespaces/:namespace', { resource: 'NAMESPACES', action: 'UPDATE', scope: 'path' }),
  rule('DELETE', '/api/v1/namespaces/:namespace', { resource: 'NAMESPACES', action: 'DELETE', scope: 'path' }),

  // --- Logs ---
  rule('GET', '/api/v1/logs/search', { resource: 'LOGS', action: 'READ', scope: 'filter_response', filterType: 'paged_namespace' }),
  rule('GET', '/api/v1/logs/:executionId/follow', { resource: 'LOGS', action: 'READ', scope: 'execution_lookup', sse: true }),
  rule('GET', '/api/v1/logs/:executionId/download', { resource: 'LOGS', action: 'READ', scope: 'execution_lookup' }),
  rule('GET', '/api/v1/logs/:executionId', { resource: 'LOGS', action: 'READ', scope: 'execution_lookup' }),
  rule('DELETE', '/api/v1/logs/:namespace/:flowId', { resource: 'LOGS', action: 'DELETE', scope: 'path' }),
  rule('DELETE', '/api/v1/logs/:executionId', { resource: 'LOGS', action: 'DELETE', scope: 'execution_lookup' }),

  // --- Metrics, Taskruns & Stats ---
  rule('GET', '/api/v1/metrics/search', { resource: 'METRICS', action: 'READ', scope: 'filter_response', filterType: 'paged_namespace' }),
  rule('GET', '/api/v1/metrics/tasks/:namespace/:flowId', { resource: 'METRICS', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/metrics/names/:namespace/:flowId', { resource: 'METRICS', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/metrics/names/:namespace/:flowId/:taskId', { resource: 'METRICS', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/metrics/aggregates/:namespace/:flowId/:metric', { resource: 'METRICS', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/metrics/aggregates/:namespace/:flowId/:taskId/:metric', { resource: 'METRICS', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/metrics/:executionId', { resource: 'METRICS', action: 'READ', scope: 'execution_lookup' }),
  rule('GET', '/api/v1/taskruns/search', { resource: 'EXECUTIONS', action: 'READ', scope: 'filter_response', filterType: 'paged_namespace' }),
  rule('POST', '/api/v1/stats/**', { resource: 'METRICS', action: 'READ', scope: 'stats_body' }),

  // --- Dashboards ---
  rule('GET', '/api/v1/dashboards', { resource: 'DASHBOARDS', action: 'READ', scope: 'any' }),
  rule('GET', '/api/v1/dashboards/defaults/definitions', { resource: 'DASHBOARDS', action: 'READ', scope: 'any' }),
  rule('GET', '/api/v1/dashboards/:id', { resource: 'DASHBOARDS', action: 'READ', scope: 'any' }),
  rule('POST', '/api/v1/dashboards/validate', { resource: 'DASHBOARDS', action: 'READ', scope: 'any' }),
  rule('POST', '/api/v1/dashboards/validate/chart', { resource: 'DASHBOARDS', action: 'READ', scope: 'any' }),
  rule('POST', '/api/v1/dashboards/charts/preview', { resource: 'DASHBOARDS', action: 'READ', scope: 'chart_body' }),
  rule('POST', '/api/v1/dashboards/charts/export', { resource: 'DASHBOARDS', action: 'READ', scope: 'chart_body' }),
  rule('POST', '/api/v1/dashboards/:id/charts/:chartId', { resource: 'DASHBOARDS', action: 'READ', scope: 'chart_body' }),
  rule('POST', '/api/v1/dashboards/:id/charts/:chartId/export', { resource: 'DASHBOARDS', action: 'READ', scope: 'chart_body' }),
  rule('POST', '/api/v1/dashboards/:id/charts/:chartId/export/to-csv', { resource: 'DASHBOARDS', action: 'READ', scope: 'chart_body' }),
  rule('POST', '/api/v1/dashboards', { resource: 'DASHBOARDS', action: 'CREATE', scope: 'global' }),
  rule('PUT', '/api/v1/dashboards/:id', { resource: 'DASHBOARDS', action: 'UPDATE', scope: 'global' }),
  rule('DELETE', '/api/v1/dashboards/:id', { resource: 'DASHBOARDS', action: 'DELETE', scope: 'global' }),

  // --- Templates ---
  rule('GET', '/api/v1/templates', { resource: 'TEMPLATES', action: 'READ', scope: 'filter_response', filterType: 'paged_namespace' }),
  rule('GET', '/api/v1/templates/search', { resource: 'TEMPLATES', action: 'READ', scope: 'filter_response', filterType: 'paged_namespace' }),
  rule('GET', '/api/v1/templates/distinct-namespaces', { resource: 'TEMPLATES', action: 'READ', scope: 'filter_response', filterType: 'string_namespaces' }),
  rule('GET', '/api/v1/templates/:namespace', { resource: 'TEMPLATES', action: 'READ', scope: 'path' }),
  rule('GET', '/api/v1/templates/:namespace/:id', { resource: 'TEMPLATES', action: 'READ', scope: 'path' }),
  rule('POST', '/api/v1/templates', { resource: 'TEMPLATES', action: 'CREATE', scope: 'json_or_yaml_namespace' }),
  rule('PUT', '/api/v1/templates/:namespace/:id', { resource: 'TEMPLATES', action: 'UPDATE', scope: 'path' }),
  rule('DELETE', '/api/v1/templates/:namespace/:id', { resource: 'TEMPLATES', action: 'DELETE', scope: 'path' })
];

export function matchPolicy(method, rawPathname, tenant = 'main') {
  const upperMethod = String(method || 'GET').toUpperCase();
  const { normalizedPath, tenantPrefix } = normalizeKestraApiPath(rawPathname, tenant);

  for (const r of POLICY_RULES) {
    if (!r.methods.has(upperMethod)) continue;
    const match = r.regex.exec(normalizedPath);
    if (!match) continue;

    const params = {};
    r.paramNames.forEach((name, idx) => {
      params[name] = decodeURIComponent(match[idx + 1]);
    });

    return {
      rule: r,
      params,
      normalizedPath,
      tenantPrefix
    };
  }

  return null;
}
