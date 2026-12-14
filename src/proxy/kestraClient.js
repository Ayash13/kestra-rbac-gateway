import { request as undiciRequest } from 'undici';

const MAX_CACHE_ENTRIES = 10_000;

export function createKestraClient(config) {
  const basicAuthHeader = `Basic ${Buffer.from(
    `${config.kestraBasicUser}:${config.kestraBasicPass}`,
    'utf8'
  ).toString('base64')}`;

  const executionNamespaceCache = new Map();

  function setCache(executionId, namespace) {
    if (executionNamespaceCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = executionNamespaceCache.keys().next().value;
      executionNamespaceCache.delete(oldestKey);
    }
    executionNamespaceCache.set(executionId, namespace);
  }

  async function resolveExecutionNamespace(executionId, tenantPrefix = '/api/v1/main') {
    if (!executionId) return null;
    if (executionNamespaceCache.has(executionId)) {
      return executionNamespaceCache.get(executionId);
    }

    const candidates = [
      `${config.kestraUrl}${tenantPrefix}/executions/${encodeURIComponent(executionId)}`
    ];
    if (tenantPrefix !== '/api/v1') {
      candidates.push(`${config.kestraUrl}/api/v1/executions/${encodeURIComponent(executionId)}`);
    }

    for (const url of candidates) {
      try {
        const res = await undiciRequest(url, {
          method: 'GET',
          headers: {
            authorization: basicAuthHeader,
            accept: 'application/json'
          }
        });

        if (res.statusCode === 200) {
          const data = await res.body.json();
          if (data && typeof data.namespace === 'string' && data.namespace) {
            setCache(executionId, data.namespace);
            return data.namespace;
          }
        } else {
          await res.body.dump();
        }
      } catch {
        // Try next candidate
      }
    }

    return null;
  }

  function clearCache() {
    executionNamespaceCache.clear();
  }

  return {
    baseUrl: config.kestraUrl,
    basicAuthHeader,
    resolveExecutionNamespace,
    clearCache
  };
}
