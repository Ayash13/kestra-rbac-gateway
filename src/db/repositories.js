import { SYSTEM_ROLES } from '../rbac/permissions.js';
import { hashPassword } from '../auth/password.js';

export function createRepositories(db) {
  const users = {
    count() {
      return db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
    },

    list() {
      return db
        .prepare(
          `SELECT id, email, display_name, is_active, is_superadmin, created_at
           FROM users ORDER BY id ASC`
        )
        .all()
        .map(mapUserRow);
    },

    findById(id) {
      const row = db
        .prepare(
          `SELECT id, email, display_name, password_hash, is_active, is_superadmin, created_at
           FROM users WHERE id = ?`
        )
        .get(Number(id));
      return row ? mapUserRow(row, true) : null;
    },

    findByEmail(email) {
      const row = db
        .prepare(
          `SELECT id, email, display_name, password_hash, is_active, is_superadmin, created_at
           FROM users WHERE LOWER(email) = LOWER(?)`
        )
        .get(String(email).trim());
      return row ? mapUserRow(row, true) : null;
    },

    create({ email, displayName, passwordHash, isActive = true, isSuperadmin = false }) {
      const stmt = db.prepare(
        `INSERT INTO users (email, display_name, password_hash, is_active, is_superadmin)
         VALUES (?, ?, ?, ?, ?)`
      );
      const result = stmt.run(
        email.trim().toLowerCase(),
        displayName.trim(),
        passwordHash,
        isActive ? 1 : 0,
        isSuperadmin ? 1 : 0
      );
      return users.findById(result.lastInsertRowid);
    },

    update(id, fields) {
      const updates = [];
      const params = [];
      if (fields.displayName !== undefined) {
        updates.push('display_name = ?');
        params.push(fields.displayName.trim());
      }
      if (fields.passwordHash !== undefined) {
        updates.push('password_hash = ?');
        params.push(fields.passwordHash);
      }
      if (fields.isActive !== undefined) {
        updates.push('is_active = ?');
        params.push(fields.isActive ? 1 : 0);
      }
      if (fields.isSuperadmin !== undefined) {
        updates.push('is_superadmin = ?');
        params.push(fields.isSuperadmin ? 1 : 0);
      }
      if (updates.length === 0) return users.findById(id);
      params.push(Number(id));
      db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
      return users.findById(id);
    },

    remove(id) {
      const res = db.prepare('DELETE FROM users WHERE id = ?').run(Number(id));
      return res.changes > 0;
    }
  };

  const groups = {
    list() {
      const rows = db
        .prepare('SELECT id, name, description, created_at FROM groups ORDER BY name ASC')
        .all();
      return rows.map((g) => ({
        id: g.id,
        name: g.name,
        description: g.description,
        createdAt: g.created_at,
        memberIds: db
          .prepare('SELECT user_id FROM user_groups WHERE group_id = ? ORDER BY user_id ASC')
          .all(g.id)
          .map((m) => m.user_id)
      }));
    },

    findById(id) {
      const row = db
        .prepare('SELECT id, name, description, created_at FROM groups WHERE id = ?')
        .get(Number(id));
      if (!row) return null;
      return {
        id: row.id,
        name: row.name,
        description: row.description,
        createdAt: row.created_at,
        memberIds: db
          .prepare('SELECT user_id FROM user_groups WHERE group_id = ? ORDER BY user_id ASC')
          .all(row.id)
          .map((m) => m.user_id)
      };
    },

    create({ name, description = '' }) {
      const res = db
        .prepare('INSERT INTO groups (name, description) VALUES (?, ?)')
        .run(name.trim(), description.trim());
      return groups.findById(res.lastInsertRowid);
    },

    update(id, { name, description }) {
      const updates = [];
      const params = [];
      if (name !== undefined) {
        updates.push('name = ?');
        params.push(name.trim());
      }
      if (description !== undefined) {
        updates.push('description = ?');
        params.push(description.trim());
      }
      if (updates.length > 0) {
        params.push(Number(id));
        db.prepare(`UPDATE groups SET ${updates.join(', ')} WHERE id = ?`).run(...params);
      }
      return groups.findById(id);
    },

    remove(id) {
      db.prepare("DELETE FROM role_bindings WHERE subject_type = 'group' AND subject_id = ?").run(
        Number(id)
      );
      const res = db.prepare('DELETE FROM groups WHERE id = ?').run(Number(id));
      return res.changes > 0;
    },

    addMember(groupId, userId) {
      db.prepare('INSERT OR IGNORE INTO user_groups (user_id, group_id) VALUES (?, ?)').run(
        Number(userId),
        Number(groupId)
      );
      return groups.findById(groupId);
    },

    removeMember(groupId, userId) {
      db.prepare('DELETE FROM user_groups WHERE user_id = ? AND group_id = ?').run(
        Number(userId),
        Number(groupId)
      );
      return groups.findById(groupId);
    }
  };

  const roles = {
    list() {
      return db
        .prepare(
          'SELECT id, name, description, is_system, permissions_json, created_at FROM roles ORDER BY is_system DESC, name ASC'
        )
        .all()
        .map(mapRoleRow);
    },

    findById(id) {
      const row = db
        .prepare(
          'SELECT id, name, description, is_system, permissions_json, created_at FROM roles WHERE id = ?'
        )
        .get(Number(id));
      return row ? mapRoleRow(row) : null;
    },

    findByName(name) {
      const row = db
        .prepare(
          'SELECT id, name, description, is_system, permissions_json, created_at FROM roles WHERE name = ?'
        )
        .get(String(name).trim());
      return row ? mapRoleRow(row) : null;
    },

    create({ name, description = '', permissions, isSystem = false }) {
      const res = db
        .prepare(
          'INSERT INTO roles (name, description, is_system, permissions_json) VALUES (?, ?, ?, ?)'
        )
        .run(name.trim(), description.trim(), isSystem ? 1 : 0, JSON.stringify(permissions));
      return roles.findById(res.lastInsertRowid);
    },

    update(id, { description, permissions }) {
      const updates = [];
      const params = [];
      if (description !== undefined) {
        updates.push('description = ?');
        params.push(description.trim());
      }
      if (permissions !== undefined) {
        updates.push('permissions_json = ?');
        params.push(JSON.stringify(permissions));
      }
      if (updates.length > 0) {
        params.push(Number(id));
        db.prepare(`UPDATE roles SET ${updates.join(', ')} WHERE id = ?`).run(...params);
      }
      return roles.findById(id);
    },

    remove(id) {
      const existing = roles.findById(id);
      if (!existing) return { deleted: false, reason: 'not_found' };
      if (existing.isSystem) return { deleted: false, reason: 'system_role' };
      db.prepare('DELETE FROM roles WHERE id = ?').run(Number(id));
      return { deleted: true };
    }
  };

  const bindings = {
    list() {
      return db
        .prepare(
          `SELECT rb.id, rb.subject_type, rb.subject_id, rb.role_id, rb.namespace_pattern, rb.created_at,
                  r.name AS role_name,
                  CASE
                    WHEN rb.subject_type = 'user' THEN (SELECT email FROM users WHERE id = rb.subject_id)
                    ELSE (SELECT name FROM groups WHERE id = rb.subject_id)
                  END AS subject_label
           FROM role_bindings rb
           JOIN roles r ON r.id = rb.role_id
           ORDER BY rb.id DESC`
        )
        .all()
        .map((row) => ({
          id: row.id,
          subjectType: row.subject_type,
          subjectId: row.subject_id,
          subjectLabel: row.subject_label,
          roleId: row.role_id,
          roleName: row.role_name,
          namespacePattern: row.namespace_pattern,
          createdAt: row.created_at
        }));
    },

    create({ subjectType, subjectId, roleId, namespacePattern }) {
      const res = db
        .prepare(
          `INSERT INTO role_bindings (subject_type, subject_id, role_id, namespace_pattern)
           VALUES (?, ?, ?, ?)`
        )
        .run(subjectType, Number(subjectId), Number(roleId), namespacePattern.trim());
      return bindings.list().find((b) => b.id === Number(res.lastInsertRowid)) || null;
    },

    remove(id) {
      const res = db.prepare('DELETE FROM role_bindings WHERE id = ?').run(Number(id));
      return res.changes > 0;
    },

    getEffectiveBindingsForUser(userId) {
      const rows = db
        .prepare(
          `SELECT DISTINCT r.name AS role_name, r.permissions_json, rb.namespace_pattern
           FROM role_bindings rb
           JOIN roles r ON r.id = rb.role_id
           WHERE (rb.subject_type = 'user' AND rb.subject_id = ?)
              OR (rb.subject_type = 'group' AND rb.subject_id IN (
                    SELECT group_id FROM user_groups WHERE user_id = ?
                 ))`
        )
        .all(Number(userId), Number(userId));

      return rows.map((row) => ({
        roleName: row.role_name,
        namespacePattern: row.namespace_pattern,
        permissions: new Set(JSON.parse(row.permissions_json))
      }));
    }
  };

  const tokens = {
    listAll() {
      return db
        .prepare(
          `SELECT t.id, t.user_id, u.email AS user_email, t.name, t.token_prefix,
                  t.expires_at, t.last_used_at, t.created_at
           FROM api_tokens t
           JOIN users u ON u.id = t.user_id
           ORDER BY t.id DESC`
        )
        .all()
        .map(mapTokenRow);
    },

    listForUser(userId) {
      return db
        .prepare(
          `SELECT t.id, t.user_id, u.email AS user_email, t.name, t.token_prefix,
                  t.expires_at, t.last_used_at, t.created_at
           FROM api_tokens t
           JOIN users u ON u.id = t.user_id
           WHERE t.user_id = ?
           ORDER BY t.id DESC`
        )
        .all(Number(userId))
        .map(mapTokenRow);
    },

    create({ userId, name, tokenPrefix, tokenHash, expiresAt = null }) {
      const res = db
        .prepare(
          `INSERT INTO api_tokens (user_id, name, token_prefix, token_hash, expires_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(Number(userId), name.trim(), tokenPrefix, tokenHash, expiresAt);
      return tokens.listAll().find((t) => t.id === Number(res.lastInsertRowid)) || null;
    },

    findByHash(tokenHash) {
      const row = db
        .prepare(
          `SELECT id, user_id, name, token_prefix, expires_at, last_used_at
           FROM api_tokens WHERE token_hash = ?`
        )
        .get(tokenHash);
      return row || null;
    },

    touchLastUsed(id) {
      db.prepare("UPDATE api_tokens SET last_used_at = datetime('now') WHERE id = ?").run(
        Number(id)
      );
    },

    remove(id) {
      const res = db.prepare('DELETE FROM api_tokens WHERE id = ?').run(Number(id));
      return res.changes > 0;
    }
  };

  const auditLogs = {
    insert({
      principalType,
      userId = null,
      userEmail = null,
      method,
      path,
      resource = null,
      action = null,
      targetNamespace = null,
      decision,
      statusCode = null,
      reason = null,
      ipAddress = null
    }) {
      db.prepare(
        `INSERT INTO audit_logs
         (principal_type, user_id, user_email, method, path, resource, action, target_namespace, decision, status_code, reason, ip_address)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        principalType,
        userId,
        userEmail,
        method,
        path,
        resource,
        action,
        targetNamespace,
        decision,
        statusCode,
        reason,
        ipAddress
      );
    },

    list({ limit = 100, offset = 0, decision = null, userEmail = null, namespace = null } = {}) {
      const clauses = [];
      const params = [];

      if (decision) {
        clauses.push('decision = ?');
        params.push(decision);
      }
      if (userEmail) {
        clauses.push('LOWER(user_email) LIKE LOWER(?)');
        params.push(`%${userEmail}%`);
      }
      if (namespace) {
        clauses.push('target_namespace LIKE ?');
        params.push(`%${namespace}%`);
      }

      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
      const safeOffset = Math.max(Number(offset) || 0, 0);

      const rows = db
        .prepare(
          `SELECT id, principal_type, user_id, user_email, method, path, resource, action,
                  target_namespace, decision, status_code, reason, ip_address, created_at
           FROM audit_logs ${where}
           ORDER BY id DESC
           LIMIT ? OFFSET ?`
        )
        .all(...params, safeLimit, safeOffset);

      const total = db
        .prepare(`SELECT COUNT(*) AS count FROM audit_logs ${where}`)
        .get(...params).count;

      return {
        total,
        results: rows.map((r) => ({
          id: r.id,
          principalType: r.principal_type,
          userId: r.user_id,
          userEmail: r.user_email,
          method: r.method,
          path: r.path,
          resource: r.resource,
          action: r.action,
          targetNamespace: r.target_namespace,
          decision: r.decision,
          statusCode: r.status_code,
          reason: r.reason,
          ipAddress: r.ip_address,
          createdAt: r.created_at
        }))
      };
    }
  };

  return { users, groups, roles, bindings, tokens, auditLogs };
}

export async function seedDefaults(repos, config) {
  for (const sysRole of SYSTEM_ROLES) {
    const existing = repos.roles.findByName(sysRole.name);
    if (!existing) {
      repos.roles.create({
        name: sysRole.name,
        description: sysRole.description,
        permissions: sysRole.permissions,
        isSystem: true
      });
    }
  }

  if (repos.users.count() === 0) {
    const passwordHash = await hashPassword(config.seedAdminPass);
    repos.users.create({
      email: config.seedAdminEmail,
      displayName: 'Gateway Superadmin',
      passwordHash,
      isActive: true,
      isSuperadmin: true
    });
  }
}

function mapUserRow(row, includePasswordHash = false) {
  const user = {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    isActive: Boolean(row.is_active),
    isSuperadmin: Boolean(row.is_superadmin),
    createdAt: row.created_at
  };
  if (includePasswordHash) {
    user.passwordHash = row.password_hash;
  }
  return user;
}

function mapRoleRow(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    isSystem: Boolean(row.is_system),
    permissions: JSON.parse(row.permissions_json),
    createdAt: row.created_at
  };
}

function mapTokenRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    userEmail: row.user_email,
    name: row.name,
    tokenPrefix: row.token_prefix,
    expiresAt: row.expires_at,
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at
  };
}
