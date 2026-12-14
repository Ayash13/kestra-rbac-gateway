import { matchNamespace } from './namespaceMatcher.js';

export function can(principal, resource, action, targetNamespace = null) {
  if (!principal) {
    return { allowed: false, reason: 'Authentication required' };
  }

  if (principal.isSuperadmin) {
    return { allowed: true, reason: 'superadmin' };
  }

  const requiredPermission = `${resource}:${action}`;
  const bindings = principal.bindings || [];

  for (const binding of bindings) {
    const hasPerm =
      binding.permissions instanceof Set
        ? binding.permissions.has(requiredPermission)
        : Array.isArray(binding.permissions) && binding.permissions.includes(requiredPermission);

    if (!hasPerm) continue;

    if (targetNamespace === null) {
      return { allowed: true, reason: `role:${binding.roleName} (${binding.namespacePattern})` };
    }

    if (targetNamespace === '*') {
      if (binding.namespacePattern === '*') {
        return { allowed: true, reason: `role:${binding.roleName} (*)` };
      }
      continue;
    }

    if (matchNamespace(binding.namespacePattern, targetNamespace)) {
      return { allowed: true, reason: `role:${binding.roleName} (${binding.namespacePattern})` };
    }
  }

  const scopeDesc = targetNamespace ? ` on namespace "${targetNamespace}"` : '';
  return {
    allowed: false,
    reason: `Missing permission ${requiredPermission}${scopeDesc}`
  };
}

export function canAllNamespaces(principal, resource, action, namespaces) {
  if (!Array.isArray(namespaces) || namespaces.length === 0) {
    return { allowed: false, reason: 'No target namespaces provided' };
  }

  const unique = [...new Set(namespaces)];
  for (const ns of unique) {
    const decision = can(principal, resource, action, ns);
    if (!decision.allowed) {
      return { ...decision, deniedNamespace: ns };
    }
  }

  return { allowed: true, reason: 'all-namespaces-authorized' };
}

export function getAllowedNamespacePatterns(principal, resource, action) {
  if (!principal) return [];
  if (principal.isSuperadmin) return ['*'];

  const requiredPermission = `${resource}:${action}`;
  const patterns = new Set();

  for (const binding of principal.bindings || []) {
    const hasPerm =
      binding.permissions instanceof Set
        ? binding.permissions.has(requiredPermission)
        : Array.isArray(binding.permissions) && binding.permissions.includes(requiredPermission);

    if (hasPerm) {
      patterns.add(binding.namespacePattern);
    }
  }

  return [...patterns];
}

export function serializePrincipal(principal) {
  if (!principal) return null;
  return {
    type: principal.type,
    userId: principal.userId,
    email: principal.email,
    displayName: principal.displayName,
    isSuperadmin: Boolean(principal.isSuperadmin),
    bindings: (principal.bindings || []).map((b) => ({
      roleName: b.roleName,
      namespacePattern: b.namespacePattern,
      permissions: b.permissions instanceof Set ? [...b.permissions] : b.permissions
    }))
  };
}
