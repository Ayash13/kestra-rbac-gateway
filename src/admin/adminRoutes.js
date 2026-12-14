import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { can } from '../rbac/evaluator.js';
import { RESOURCE_ACTIONS, ALL_PERMISSIONS, validatePermissions } from '../rbac/permissions.js';
import { isValidNamespacePattern } from '../rbac/namespaceMatcher.js';
import { hashPassword, generateApiToken } from '../auth/password.js';
import { isBrowserNavigation } from '../auth/authMiddleware.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');

export function registerAdminRoutes(fastify, { repos, authenticate }) {
  function requireAdminPermission(action) {
    return async (req, reply) => {
      await authenticate(req);
      if (!req.principal) {
        if (isBrowserNavigation(req)) {
          return reply.redirect(`/auth/login?next=${encodeURIComponent(req.url)}`);
        }
        return reply.code(401).send({ error: 'Authentication required' });
      }
      const decision = can(req.principal, 'GATEWAY_ADMIN', action, null);
      if (!decision.allowed) {
        repos.auditLogs.insert({
          principalType: req.principal.type,
          userId: req.principal.userId,
          userEmail: req.principal.email,
          method: req.method,
          path: req.url.split('?')[0],
          resource: 'GATEWAY_ADMIN',
          action,
          decision: 'DENY',
          statusCode: 403,
          reason: decision.reason,
          ipAddress: req.ip
        });
        return reply.code(403).send({ error: 'Forbidden', reason: decision.reason });
      }
    };
  }

  // Admin Console HTML
  fastify.get('/gw-admin', { preHandler: requireAdminPermission('READ') }, async (_req, reply) => {
    const html = fs.readFileSync(path.join(PUBLIC_DIR, 'admin.html'), 'utf8');
    return reply.type('text/html; charset=utf-8').send(html);
  });

  // Permissions metadata
  fastify.get('/gw-admin/api/meta', { preHandler: requireAdminPermission('READ') }, async () => ({
    resourceActions: RESOURCE_ACTIONS,
    allPermissions: ALL_PERMISSIONS
  }));

  // --- Users ---
  fastify.get('/gw-admin/api/users', { preHandler: requireAdminPermission('READ') }, async () => ({
    results: repos.users.list()
  }));

  fastify.post('/gw-admin/api/users', { preHandler: requireAdminPermission('CREATE') }, async (req, reply) => {
    const { email, displayName, password, isSuperadmin = false } = req.body || {};
    if (!email || !password || String(password).length < 8) {
      return reply.code(400).send({ error: 'Valid email and password (min 8 chars) are required' });
    }
    if (isSuperadmin && !req.principal.isSuperadmin) {
      return reply.code(403).send({ error: 'Only a superadmin can create another superadmin' });
    }
    if (repos.users.findByEmail(email)) {
      return reply.code(409).send({ error: 'User with this email already exists' });
    }
    const passwordHash = await hashPassword(String(password));
    const user = repos.users.create({
      email,
      displayName: displayName || email.split('@')[0],
      passwordHash,
      isActive: true,
      isSuperadmin: Boolean(isSuperadmin)
    });
    delete user.passwordHash;
    return reply.code(201).send(user);
  });

  fastify.patch('/gw-admin/api/users/:id', { preHandler: requireAdminPermission('UPDATE') }, async (req, reply) => {
    const target = repos.users.findById(req.params.id);
    if (!target) return reply.code(404).send({ error: 'User not found' });

    const { displayName, password, isActive, isSuperadmin } = req.body || {};
    if (isSuperadmin !== undefined && !req.principal.isSuperadmin) {
      return reply.code(403).send({ error: 'Only a superadmin can change superadmin status' });
    }

    const updates = {};
    if (displayName !== undefined) updates.displayName = String(displayName);
    if (password !== undefined) {
      if (String(password).length < 8) {
        return reply.code(400).send({ error: 'Password must be at least 8 characters' });
      }
      updates.passwordHash = await hashPassword(String(password));
    }
    if (isActive !== undefined) updates.isActive = Boolean(isActive);
    if (isSuperadmin !== undefined) updates.isSuperadmin = Boolean(isSuperadmin);

    const updated = repos.users.update(req.params.id, updates);
    delete updated.passwordHash;
    return reply.send(updated);
  });

  fastify.delete('/gw-admin/api/users/:id', { preHandler: requireAdminPermission('DELETE') }, async (req, reply) => {
    if (Number(req.params.id) === req.principal.userId) {
      return reply.code(400).send({ error: 'Cannot delete your own active account' });
    }
    const ok = repos.users.remove(req.params.id);
    if (!ok) return reply.code(404).send({ error: 'User not found' });
    return reply.code(204).send();
  });

  // --- Groups ---
  fastify.get('/gw-admin/api/groups', { preHandler: requireAdminPermission('READ') }, async () => ({
    results: repos.groups.list()
  }));

  fastify.post('/gw-admin/api/groups', { preHandler: requireAdminPermission('CREATE') }, async (req, reply) => {
    const { name, description = '' } = req.body || {};
    if (!name || !String(name).trim()) {
      return reply.code(400).send({ error: 'Group name is required' });
    }
    try {
      const group = repos.groups.create({ name: String(name), description: String(description) });
      return reply.code(201).send(group);
    } catch {
      return reply.code(409).send({ error: 'Group already exists' });
    }
  });

  fastify.delete('/gw-admin/api/groups/:id', { preHandler: requireAdminPermission('DELETE') }, async (req, reply) => {
    const ok = repos.groups.remove(req.params.id);
    if (!ok) return reply.code(404).send({ error: 'Group not found' });
    return reply.code(204).send();
  });

  fastify.post(
    '/gw-admin/api/groups/:id/members/:userId',
    { preHandler: requireAdminPermission('UPDATE') },
    async (req, reply) => {
      if (!repos.groups.findById(req.params.id)) return reply.code(404).send({ error: 'Group not found' });
      if (!repos.users.findById(req.params.userId)) return reply.code(404).send({ error: 'User not found' });
      const group = repos.groups.addMember(req.params.id, req.params.userId);
      return reply.send(group);
    }
  );

  fastify.delete(
    '/gw-admin/api/groups/:id/members/:userId',
    { preHandler: requireAdminPermission('UPDATE') },
    async (req, reply) => {
      if (!repos.groups.findById(req.params.id)) return reply.code(404).send({ error: 'Group not found' });
      const group = repos.groups.removeMember(req.params.id, req.params.userId);
      return reply.send(group);
    }
  );

  // --- Roles ---
  fastify.get('/gw-admin/api/roles', { preHandler: requireAdminPermission('READ') }, async () => ({
    results: repos.roles.list()
  }));

  fastify.post('/gw-admin/api/roles', { preHandler: requireAdminPermission('CREATE') }, async (req, reply) => {
    const { name, description = '', permissions } = req.body || {};
    if (!name || !String(name).trim()) {
      return reply.code(400).send({ error: 'Role name is required' });
    }
    const validation = validatePermissions(permissions);
    if (!validation.valid) {
      return reply.code(400).send({ error: validation.error });
    }
    try {
      const role = repos.roles.create({
        name: String(name),
        description: String(description),
        permissions: validation.normalized,
        isSystem: false
      });
      return reply.code(201).send(role);
    } catch {
      return reply.code(409).send({ error: 'Role name already exists' });
    }
  });

  fastify.patch('/gw-admin/api/roles/:id', { preHandler: requireAdminPermission('UPDATE') }, async (req, reply) => {
    const existing = repos.roles.findById(req.params.id);
    if (!existing) return reply.code(404).send({ error: 'Role not found' });
    if (existing.isSystem) return reply.code(400).send({ error: 'System roles cannot be modified' });

    const { description, permissions } = req.body || {};
    let normalized;
    if (permissions !== undefined) {
      const validation = validatePermissions(permissions);
      if (!validation.valid) return reply.code(400).send({ error: validation.error });
      normalized = validation.normalized;
    }

    const updated = repos.roles.update(req.params.id, { description, permissions: normalized });
    return reply.send(updated);
  });

  fastify.delete('/gw-admin/api/roles/:id', { preHandler: requireAdminPermission('DELETE') }, async (req, reply) => {
    const res = repos.roles.remove(req.params.id);
    if (!res.deleted) {
      if (res.reason === 'system_role') {
        return reply.code(400).send({ error: 'System roles cannot be deleted' });
      }
      return reply.code(404).send({ error: 'Role not found' });
    }
    return reply.code(204).send();
  });

  // --- Role Bindings ---
  fastify.get('/gw-admin/api/bindings', { preHandler: requireAdminPermission('READ') }, async () => ({
    results: repos.bindings.list()
  }));

  fastify.post('/gw-admin/api/bindings', { preHandler: requireAdminPermission('CREATE') }, async (req, reply) => {
    const { subjectType, subjectId, roleId, namespacePattern } = req.body || {};
    if (!['user', 'group'].includes(subjectType)) {
      return reply.code(400).send({ error: 'subjectType must be "user" or "group"' });
    }
    if (!isValidNamespacePattern(namespacePattern)) {
      return reply
        .code(400)
        .send({ error: 'Invalid namespacePattern. Use "*", "ns", or "ns.*"' });
    }
    if (!repos.roles.findById(roleId)) {
      return reply.code(404).send({ error: 'Role not found' });
    }
    if (subjectType === 'user' && !repos.users.findById(subjectId)) {
      return reply.code(404).send({ error: 'User not found' });
    }
    if (subjectType === 'group' && !repos.groups.findById(subjectId)) {
      return reply.code(404).send({ error: 'Group not found' });
    }

    try {
      const binding = repos.bindings.create({
        subjectType,
        subjectId,
        roleId,
        namespacePattern
      });
      return reply.code(201).send(binding);
    } catch {
      return reply.code(409).send({ error: 'Duplicate role binding already exists' });
    }
  });

  fastify.delete('/gw-admin/api/bindings/:id', { preHandler: requireAdminPermission('DELETE') }, async (req, reply) => {
    const ok = repos.bindings.remove(req.params.id);
    if (!ok) return reply.code(404).send({ error: 'Binding not found' });
    return reply.code(204).send();
  });

  // --- Scoped API Tokens ---
  fastify.get('/gw-admin/api/tokens', { preHandler: requireAdminPermission('READ') }, async () => ({
    results: repos.tokens.listAll()
  }));

  fastify.post('/gw-admin/api/tokens', { preHandler: requireAdminPermission('CREATE') }, async (req, reply) => {
    const { userId, name, expiresAt = null } = req.body || {};
    if (!name || !String(name).trim()) {
      return reply.code(400).send({ error: 'Token name is required' });
    }
    const targetUserId = userId ?? req.principal.userId;
    if (!repos.users.findById(targetUserId)) {
      return reply.code(404).send({ error: 'User not found' });
    }

    const { rawToken, prefix, hash } = generateApiToken();
    const token = repos.tokens.create({
      userId: targetUserId,
      name: String(name),
      tokenPrefix: prefix,
      tokenHash: hash,
      expiresAt
    });
    return reply.code(201).send({ ...token, rawToken });
  });

  fastify.delete('/gw-admin/api/tokens/:id', { preHandler: requireAdminPermission('DELETE') }, async (req, reply) => {
    const ok = repos.tokens.remove(req.params.id);
    if (!ok) return reply.code(404).send({ error: 'Token not found' });
    return reply.code(204).send();
  });

  // --- Audit Logs ---
  fastify.get('/gw-admin/api/audit-logs', { preHandler: requireAdminPermission('READ') }, async (req) => {
    return repos.auditLogs.list({
      limit: req.query?.limit,
      offset: req.query?.offset,
      decision: req.query?.decision || null,
      userEmail: req.query?.userEmail || null,
      namespace: req.query?.namespace || null
    });
  });
}
