import { hashApiToken } from './password.js';

export const SESSION_COOKIE_NAME = 'krg_session';

export function createAuthMiddleware({ fastify, repos }) {
  return async function authenticateRequest(req) {
    req.principal = null;

    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const tokenValue = authHeader.slice(7).trim();

      if (tokenValue.startsWith('krg_')) {
        const tokenHash = hashApiToken(tokenValue);
        const tokenRow = repos.tokens.findByHash(tokenHash);
        if (!tokenRow) return null;

        if (tokenRow.expires_at && new Date(tokenRow.expires_at).getTime() <= Date.now()) {
          return null;
        }

        const user = repos.users.findById(tokenRow.user_id);
        if (!user || !user.isActive) return null;

        repos.tokens.touchLastUsed(tokenRow.id);
        req.principal = buildPrincipal('api_token', user, repos);
        return req.principal;
      }

      try {
        const decoded = fastify.jwt.verify(tokenValue);
        const user = repos.users.findById(decoded.sub);
        if (!user || !user.isActive) return null;
        req.principal = buildPrincipal('user', user, repos);
        return req.principal;
      } catch {
        return null;
      }
    }

    const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (cookieToken) {
      try {
        const decoded = fastify.jwt.verify(cookieToken);
        const user = repos.users.findById(decoded.sub);
        if (!user || !user.isActive) return null;
        req.principal = buildPrincipal('user', user, repos);
        return req.principal;
      } catch {
        return null;
      }
    }

    return null;
  };
}

function buildPrincipal(type, user, repos) {
  return {
    type,
    userId: user.id,
    email: user.email,
    displayName: user.displayName,
    isSuperadmin: user.isSuperadmin,
    bindings: repos.bindings.getEffectiveBindingsForUser(user.id)
  };
}

export function isBrowserNavigation(req) {
  const accept = req.headers.accept || '';
  return req.method === 'GET' && accept.includes('text/html') && !req.url.startsWith('/api/');
}
