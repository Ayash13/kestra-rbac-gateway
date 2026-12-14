export const RESOURCE_ACTIONS = Object.freeze({
  FLOWS: ['READ', 'CREATE', 'UPDATE', 'DELETE'],
  EXECUTIONS: ['READ', 'CREATE', 'UPDATE', 'DELETE'],
  TRIGGERS: ['READ', 'UPDATE', 'DELETE'],
  NAMESPACES: ['READ', 'CREATE', 'UPDATE', 'DELETE'],
  NAMESPACE_FILES: ['READ', 'CREATE', 'UPDATE', 'DELETE'],
  KV_STORE: ['READ', 'CREATE', 'UPDATE', 'DELETE'],
  LOGS: ['READ', 'DELETE'],
  METRICS: ['READ'],
  DASHBOARDS: ['READ', 'CREATE', 'UPDATE', 'DELETE'],
  BLUEPRINTS: ['READ', 'CREATE', 'UPDATE', 'DELETE'],
  PLUGINS: ['READ'],
  TEMPLATES: ['READ', 'CREATE', 'UPDATE', 'DELETE'],
  AI: ['READ', 'CREATE'],
  MCP: ['READ', 'CREATE', 'UPDATE', 'DELETE'],
  GATEWAY_ADMIN: ['READ', 'CREATE', 'UPDATE', 'DELETE']
});

export const ALL_PERMISSIONS = Object.freeze(
  Object.entries(RESOURCE_ACTIONS).flatMap(([resource, actions]) =>
    actions.map((action) => `${resource}:${action}`)
  )
);

const ALL_PERMISSIONS_SET = new Set(ALL_PERMISSIONS);

export function isValidPermission(permission) {
  return ALL_PERMISSIONS_SET.has(permission);
}

export function validatePermissions(permissions) {
  if (!Array.isArray(permissions) || permissions.length === 0) {
    return { valid: false, error: 'permissions must be a non-empty array' };
  }
  const invalid = permissions.filter((p) => !isValidPermission(p));
  if (invalid.length > 0) {
    return { valid: false, error: `Invalid permissions: ${invalid.join(', ')}` };
  }
  return { valid: true, normalized: [...new Set(permissions)] };
}

const VIEWER_PERMS = [
  'FLOWS:READ',
  'EXECUTIONS:READ',
  'TRIGGERS:READ',
  'NAMESPACES:READ',
  'NAMESPACE_FILES:READ',
  'LOGS:READ',
  'METRICS:READ',
  'DASHBOARDS:READ',
  'BLUEPRINTS:READ',
  'PLUGINS:READ',
  'TEMPLATES:READ'
];

const OPERATOR_PERMS = [
  ...VIEWER_PERMS,
  'EXECUTIONS:CREATE',
  'EXECUTIONS:UPDATE',
  'TRIGGERS:UPDATE'
];

const DEVELOPER_PERMS = [
  ...OPERATOR_PERMS,
  'FLOWS:CREATE',
  'FLOWS:UPDATE',
  'FLOWS:DELETE',
  'EXECUTIONS:DELETE',
  'NAMESPACE_FILES:CREATE',
  'NAMESPACE_FILES:UPDATE',
  'NAMESPACE_FILES:DELETE',
  'KV_STORE:READ',
  'KV_STORE:CREATE',
  'KV_STORE:UPDATE',
  'KV_STORE:DELETE',
  'LOGS:DELETE',
  'DASHBOARDS:CREATE',
  'DASHBOARDS:UPDATE',
  'DASHBOARDS:DELETE',
  'TEMPLATES:CREATE',
  'TEMPLATES:UPDATE',
  'TEMPLATES:DELETE',
  'AI:READ',
  'AI:CREATE'
];

const NAMESPACE_ADMIN_PERMS = [
  ...DEVELOPER_PERMS,
  'NAMESPACES:CREATE',
  'NAMESPACES:UPDATE',
  'NAMESPACES:DELETE',
  'TRIGGERS:DELETE',
  'BLUEPRINTS:CREATE',
  'BLUEPRINTS:UPDATE',
  'BLUEPRINTS:DELETE',
  'MCP:READ',
  'MCP:CREATE',
  'MCP:UPDATE',
  'MCP:DELETE'
];

export const SYSTEM_ROLES = Object.freeze([
  {
    name: 'viewer',
    description: 'Read-only access to flows, executions, logs, files, metrics, and dashboards within bound namespaces.',
    permissions: VIEWER_PERMS
  },
  {
    name: 'operator',
    description: 'Viewer permissions plus ability to trigger, pause, resume, kill, replay executions and manage triggers.',
    permissions: OPERATOR_PERMS
  },
  {
    name: 'developer',
    description: 'Full authoring access to flows, executions, namespace files, KV store, dashboards, and templates.',
    permissions: DEVELOPER_PERMS
  },
  {
    name: 'namespace_admin',
    description: 'Complete Kestra control within bound namespaces including namespace lifecycle and trigger deletion.',
    permissions: NAMESPACE_ADMIN_PERMS
  }
]);
