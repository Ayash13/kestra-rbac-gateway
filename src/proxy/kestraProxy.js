import { request as undiciRequest } from 'undici';
import { isBrowserNavigation } from '../auth/authMiddleware.js';
import { authorizeKestraApiRequest } from '../rbac/rbacMiddleware.js';
import { filterJsonResponse, filterZipExportResponse } from '../rbac/responseFilter.js';

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'origin',
  'referer',
  'sec-fetch-site',
  'sec-fetch-mode',
  'sec-fetch-dest',
  'sec-fetch-user',
  'x-csrf-token',
  'x-xsrf-token',
  'content-length',
  'authorization',
  'cookie'
]);

const STRIP_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'www-authenticate',
  'content-length'
]);

export function registerKestraProxy(fastify, { repos, kestraClient, authenticate }) {
  // Capture raw Buffer for all content types inside this scoped plugin so
  // RBAC can inspect YAML, JSON, ZIP, and multipart bodies before forwarding.
  fastify.removeAllContentTypeParsers();
  fastify.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: 50 * 1024 * 1024 }, (_req, body, done) => {
    done(null, body);
  });

  // 1. All Kestra REST API routes (/api/v1/*)
  fastify.all('/api/v1/*', async (req, reply) => {
    await authenticate(req);
    if (!req.principal) {
      return reply.code(401).send({ error: 'Authentication required' });
    }

    // Same-origin + Fetch Metadata CSRF protection for cookie-authenticated mutations
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !req.headers.authorization) {
      const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
      if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
        return reply.code(403).send({ error: 'Forbidden', reason: 'Cross-site mutation blocked (Sec-Fetch-Site)' });
      }
      if (req.headers.origin) {
        try {
          const originHost = new URL(req.headers.origin).host;
          const expectedHost = req.headers['x-forwarded-host'] || req.headers.host;
          if (expectedHost && originHost !== expectedHost) {
            return reply.code(403).send({ error: 'Forbidden', reason: 'Cross-origin mutation blocked' });
          }
        } catch {
          return reply.code(403).send({ error: 'Forbidden', reason: 'Invalid Origin header' });
        }
      }
    }

    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const authz = await authorizeKestraApiRequest({
      req,
      rawBody,
      repos,
      kestraClient
    });

    if (!authz.allowed) {
      if (authz.statusCode === 403) {
        reply.header('x-krg-denied', '1');
      }
      return reply.code(authz.statusCode).send({
        error: authz.statusCode === 403 ? 'Forbidden' : 'Request rejected',
        reason: authz.reason,
        resource: authz.matched?.rule?.resource || null,
        action: authz.matched?.rule?.action || null
      });
    }

    const { matched, resolution } = authz;
    const rule = matched.rule;
    const needsBodyInspection =
      rule.scope === 'filter_response' || Boolean(resolution.filterZipResponse) || Boolean(rule.sse);

    const upstreamUrl = `${kestraClient.baseUrl}${req.url}`;
    const upstreamHeaders = buildUpstreamHeaders(req.headers, kestraClient.basicAuthHeader, {
      forceIdentityEncoding: needsBodyInspection
    });

    const forwardBody = Buffer.isBuffer(resolution.rewrittenBody) ? resolution.rewrittenBody : rawBody;
    const hasBody = !['GET', 'HEAD'].includes(req.method) && forwardBody.length > 0;
    const upstream = await undiciRequest(upstreamUrl, {
      method: req.method,
      headers: upstreamHeaders,
      body: hasBody ? forwardBody : undefined
    });

    const resContentType = String(upstream.headers['content-type'] || '');
    const isSse = Boolean(rule.sse) || resContentType.includes('text/event-stream');

    if (isSse) {
      return streamSseResponse(req, reply, upstream);
    }

    if (rule.scope === 'filter_response' && upstream.statusCode === 200 && resContentType.includes('json')) {
      const jsonPayload = await upstream.body.json();
      const filtered = filterJsonResponse({
        principal: req.principal,
        resource: rule.resource,
        action: rule.action,
        filterType: rule.filterType,
        payload: jsonPayload
      });
      copySafeResponseHeaders(reply, upstream.headers, { stripEncoding: true });
      return reply.code(200).type('application/json; charset=utf-8').send(filtered);
    }

    if (resolution.filterZipResponse && upstream.statusCode === 200 && resContentType.includes('zip')) {
      const rawBuf = Buffer.from(await upstream.body.arrayBuffer());
      const filteredZip = filterZipExportResponse({
        principal: req.principal,
        resource: rule.resource,
        action: rule.action,
        zipBuffer: rawBuf
      });
      copySafeResponseHeaders(reply, upstream.headers, { stripEncoding: true });
      return reply.code(200).type(resContentType).send(filteredZip);
    }

    return pipeRawUpstream(reply, upstream);
  });

  // 2. Kestra Web UI & static assets (everything not handled by /auth/*, /gw-admin/*, /api/v1/*)
  fastify.all('/*', async (req, reply) => {
    await authenticate(req);

    if (!req.principal) {
      if (isBrowserNavigation(req)) {
        const next = encodeURIComponent(req.url || '/');
        return reply.redirect(`/auth/login?next=${next}`);
      }
      return reply.code(401).send({ error: 'Authentication required' });
    }

    // Fail-closed guard for any unknown /api/* route outside /api/v1/*
    if (req.url.startsWith('/api/')) {
      return reply.code(403).send({
        error: 'Forbidden',
        reason: 'Non-v1 API path denied by fail-closed policy'
      });
    }

    const upstreamUrl = `${kestraClient.baseUrl}${req.url}`;
    const acceptHeader = String(req.headers.accept || '');
    const mayReturnHtml = acceptHeader.includes('text/html') || req.url === '/' || req.url.startsWith('/ui');

    const upstreamHeaders = buildUpstreamHeaders(req.headers, kestraClient.basicAuthHeader, {
      forceIdentityEncoding: mayReturnHtml
    });

    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const hasBody = !['GET', 'HEAD'].includes(req.method) && rawBody.length > 0;

    const upstream = await undiciRequest(upstreamUrl, {
      method: req.method,
      headers: upstreamHeaders,
      body: hasBody ? rawBody : undefined
    });

    const resContentType = String(upstream.headers['content-type'] || '');
    if (resContentType.includes('text/html') && upstream.statusCode === 200) {
      const html = await upstream.body.text();
      const injected = injectUiBridge(html);
      copySafeResponseHeaders(reply, upstream.headers, { stripEncoding: true });
      if (req.cookies?.kestraBasicAuthenticated !== 'true') {
        reply.setCookie('kestraBasicAuthenticated', 'true', {
          httpOnly: false,
          sameSite: 'lax',
          path: '/'
        });
      }
      return reply.code(200).type('text/html; charset=utf-8').send(injected);
    }

    return pipeRawUpstream(reply, upstream);
  });
}

function buildUpstreamHeaders(incomingHeaders, basicAuthHeader, { forceIdentityEncoding = false } = {}) {
  const headers = {};
  for (const [key, value] of Object.entries(incomingHeaders)) {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower)) continue;
    if (forceIdentityEncoding && lower === 'accept-encoding') continue;
    if (value !== undefined) headers[lower] = value;
  }
  if (forceIdentityEncoding) {
    headers['accept-encoding'] = 'identity';
  }
  headers.authorization = basicAuthHeader;
  return headers;
}

function copySafeResponseHeaders(reply, upstreamHeaders, { stripEncoding = false } = {}) {
  for (const [key, value] of Object.entries(upstreamHeaders)) {
    const lower = key.toLowerCase();
    if (STRIP_RESPONSE_HEADERS.has(lower)) continue;
    if (stripEncoding && lower === 'content-encoding') continue;
    if (lower === 'set-cookie') continue;
    if (value !== undefined) {
      reply.header(lower, value);
    }
  }
}

function pipeRawUpstream(reply, upstream) {
  copySafeResponseHeaders(reply, upstream.headers);
  reply.code(upstream.statusCode);
  return reply.send(upstream.body);
}

function streamSseResponse(req, reply, upstream) {
  reply.hijack();
  const resHeaders = {
    'content-type': upstream.headers['content-type'] || 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no'
  };

  reply.raw.writeHead(upstream.statusCode, resHeaders);
  if (typeof reply.raw.flushHeaders === 'function') {
    reply.raw.flushHeaders();
  }
  upstream.body.pipe(reply.raw);

  req.raw.on('close', () => {
    if (!upstream.body.destroyed) {
      upstream.body.destroy();
    }
  });
}

function injectUiBridge(html) {
  const tag = '<script src="/auth/ui-bridge.js" defer></script>';
  if (html.includes('/auth/ui-bridge.js')) return html;
  if (html.includes('</body>')) {
    return html.replace('</body>', `${tag}</body>`);
  }
  return `${html}${tag}`;
}
