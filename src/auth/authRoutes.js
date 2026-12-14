import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyPassword } from './password.js';
import { SESSION_COOKIE_NAME } from './authMiddleware.js';
import { serializePrincipal } from '../rbac/evaluator.js';
import { generateUiBridgeScript } from '../proxy/uiBridge.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');

export function registerAuthRoutes(fastify, { repos, config, authenticate }) {
  fastify.get('/auth/login', async (req, reply) => {
    await authenticate(req);
    if (req.principal) {
      const next = sanitizeRedirect(req.query?.next);
      return reply.redirect(next);
    }
    const html = fs.readFileSync(path.join(PUBLIC_DIR, 'login.html'), 'utf8');
    return reply.type('text/html; charset=utf-8').send(html);
  });

  fastify.post('/auth/login', async (req, reply) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return reply.code(400).send({ error: 'Email and password are required' });
    }

    const user = repos.users.findByEmail(email);
    if (!user || !user.isActive) {
      repos.auditLogs.insert({
        principalType: 'anonymous',
        userEmail: String(email).slice(0, 120),
        method: 'POST',
        path: '/auth/login',
        resource: 'AUTH',
        action: 'LOGIN',
        decision: 'DENY',
        statusCode: 401,
        reason: 'Invalid credentials or inactive account',
        ipAddress: req.ip
      });
      return reply.code(401).send({ error: 'Invalid email or password' });
    }

    const ok = await verifyPassword(String(password), user.passwordHash);
    if (!ok) {
      repos.auditLogs.insert({
        principalType: 'anonymous',
        userId: user.id,
        userEmail: user.email,
        method: 'POST',
        path: '/auth/login',
        resource: 'AUTH',
        action: 'LOGIN',
        decision: 'DENY',
        statusCode: 401,
        reason: 'Wrong password',
        ipAddress: req.ip
      });
      return reply.code(401).send({ error: 'Invalid email or password' });
    }

    const token = fastify.jwt.sign(
      { sub: user.id, email: user.email },
      { expiresIn: config.sessionTtlSeconds }
    );

    reply.setCookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.cookieSecure,
      path: '/',
      maxAge: config.sessionTtlSeconds
    });

    // Kestra 2.x SPA checks this client-readable cookie to skip its internal /ui/login screen
    reply.setCookie('kestraBasicAuthenticated', 'true', {
      httpOnly: false,
      sameSite: 'lax',
      secure: config.cookieSecure,
      path: '/',
      maxAge: config.sessionTtlSeconds
    });

    repos.auditLogs.insert({
      principalType: 'user',
      userId: user.id,
      userEmail: user.email,
      method: 'POST',
      path: '/auth/login',
      resource: 'AUTH',
      action: 'LOGIN',
      decision: 'ALLOW',
      statusCode: 200,
      reason: 'Authenticated via password',
      ipAddress: req.ip
    });

    const principal = {
      type: 'user',
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
      isSuperadmin: user.isSuperadmin,
      bindings: repos.bindings.getEffectiveBindingsForUser(user.id)
    };

    return reply.send({
      token,
      user: serializePrincipal(principal)
    });
  });

  const handleLogout = async (req, reply) => {
    await authenticate(req);
    reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    reply.clearCookie('kestraBasicAuthenticated', { path: '/' });
    if (req.principal) {
      repos.auditLogs.insert({
        principalType: req.principal.type,
        userId: req.principal.userId,
        userEmail: req.principal.email,
        method: 'POST',
        path: req.url.split('?')[0],
        resource: 'AUTH',
        action: 'LOGOUT',
        decision: 'ALLOW',
        statusCode: 200,
        reason: 'User logged out',
        ipAddress: req.ip
      });
    }
    return reply.send({ ok: true });
  };

  fastify.post('/auth/logout', handleLogout);
  // Also intercept Kestra's native UI logout button so both logout paths clear gateway session
  fastify.post('/api/v1/logout', handleLogout);

  fastify.get('/auth/me', async (req, reply) => {
    await authenticate(req);
    if (!req.principal) {
      return reply.code(401).send({ error: 'Not authenticated' });
    }
    return reply.send(serializePrincipal(req.principal));
  });

  fastify.get('/auth/ui-bridge.js', async (_req, reply) => {
    return reply
      .type('application/javascript; charset=utf-8')
      .header('cache-control', 'no-store')
      .send(generateUiBridgeScript());
  });

  fastify.get('/auth/assets/ui.css', async (_req, reply) => {
    const css = fs.readFileSync(path.join(PUBLIC_DIR, 'assets/ui.css'), 'utf8');
    return reply
      .type('text/css; charset=utf-8')
      .header('cache-control', 'no-cache')
      .send(css);
  });

  fastify.get('/auth/assets/ui-kit.js', async (_req, reply) => {
    const js = fs.readFileSync(path.join(PUBLIC_DIR, 'assets/ui-kit.js'), 'utf8');
    return reply
      .type('application/javascript; charset=utf-8')
      .header('cache-control', 'no-cache')
      .send(js);
  });
}

function sanitizeRedirect(next) {
  if (typeof next === 'string' && next.startsWith('/') && !next.startsWith('//')) {
    return next;
  }
  return '/';
}
