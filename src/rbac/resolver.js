import yaml from 'js-yaml';
import AdmZip from 'adm-zip';
import { getAllowedNamespacePatterns } from './evaluator.js';

/**
 * Extracts target namespace(s) from a request based on the matched policy rule's `scope`.
 * Returns:
 *   { ok: true, namespaces: string[] | null, rewrittenBody?: Buffer, filterZipResponse?: boolean }
 *   OR { ok: false, statusCode: number, reason: string }
 */
export async function resolveTargetNamespaces({
  principal,
  rule,
  params,
  query,
  rawBody,
  contentType,
  tenantPrefix,
  kestraClient
}) {
  switch (rule.scope) {
    case 'any':
    case 'filter_response':
      return { ok: true, namespaces: null };

    case 'global':
      return { ok: true, namespaces: ['*'] };

    case 'path': {
      const ns = params.namespace;
      if (!ns) return { ok: false, statusCode: 400, reason: 'Missing namespace path parameter' };
      return { ok: true, namespaces: [ns] };
    }

    case 'yaml_single': {
      const parsed = parseSingleFlowDoc(rawBody, contentType);
      if (!parsed.ok) return parsed;
      return { ok: true, namespaces: [parsed.namespace] };
    }

    case 'path_and_yaml_single': {
      const pathNs = params.namespace;
      const parsed = parseSingleFlowDoc(rawBody, contentType);
      if (!parsed.ok) return parsed;
      if (parsed.namespace !== pathNs) {
        return {
          ok: false,
          statusCode: 400,
          reason: `Namespace mismatch: URL "${pathNs}" does not match payload "${parsed.namespace}"`
        };
      }
      return { ok: true, namespaces: [pathNs] };
    }

    case 'yaml_multi': {
      const parsed = parseMultiFlowDocs(rawBody, contentType);
      if (!parsed.ok) return parsed;
      return { ok: true, namespaces: parsed.namespaces };
    }

    case 'path_and_yaml_multi': {
      const pathNs = params.namespace;
      const parsed = parseMultiFlowDocs(rawBody, contentType);
      if (!parsed.ok) return parsed;
      const mismatch = parsed.namespaces.find((ns) => ns !== pathNs);
      if (mismatch) {
        return {
          ok: false,
          statusCode: 400,
          reason: `Namespace mismatch: URL "${pathNs}" does not match payload "${mismatch}"`
        };
      }
      return { ok: true, namespaces: [pathNs] };
    }

    case 'import_payload': {
      return parseImportPayload(rawBody, contentType);
    }

    case 'json_namespace': {
      const obj = parseJson(rawBody);
      if (!obj.ok) return obj;
      const ns = obj.data?.namespace || obj.data?.trigger?.namespace;
      if (!ns || typeof ns !== 'string') {
        return { ok: false, statusCode: 400, reason: 'Missing "namespace" field in JSON body' };
      }
      return { ok: true, namespaces: [ns] };
    }

    case 'json_namespace_or_global': {
      const obj = parseJson(rawBody);
      if (!obj.ok) return obj;
      const ns = obj.data?.namespace;
      if (typeof ns === 'string' && ns.trim()) {
        return { ok: true, namespaces: [ns.trim()] };
      }
      return { ok: true, namespaces: ['*'] };
    }

    case 'json_id': {
      const obj = parseJson(rawBody);
      if (!obj.ok) return obj;
      if (!obj.data?.id || typeof obj.data.id !== 'string') {
        return { ok: false, statusCode: 400, reason: 'Missing "id" field in JSON body' };
      }
      return { ok: true, namespaces: [obj.data.id] };
    }

    case 'json_or_yaml_namespace': {
      if ((contentType || '').includes('json')) {
        const obj = parseJson(rawBody);
        if (!obj.ok) return obj;
        if (!obj.data?.namespace) {
          return { ok: false, statusCode: 400, reason: 'Missing "namespace" in JSON payload' };
        }
        return { ok: true, namespaces: [obj.data.namespace] };
      }
      const parsed = parseSingleFlowDoc(rawBody, contentType);
      if (!parsed.ok) return parsed;
      return { ok: true, namespaces: [parsed.namespace] };
    }

    case 'body_id_list': {
      const obj = parseJson(rawBody);
      if (!obj.ok) return obj;
      if (!Array.isArray(obj.data) || obj.data.length === 0) {
        return { ok: false, statusCode: 400, reason: 'Expected non-empty JSON array of items' };
      }
      const namespaces = [];
      for (const item of obj.data) {
        if (!item || typeof item.namespace !== 'string' || !item.namespace) {
          return { ok: false, statusCode: 400, reason: 'Every item in bulk payload must include a valid "namespace"' };
        }
        namespaces.push(item.namespace);
      }
      return { ok: true, namespaces: [...new Set(namespaces)] };
    }

    case 'body_execution_ids': {
      const obj = parseJson(rawBody);
      if (!obj.ok) return obj;
      if (!Array.isArray(obj.data) || obj.data.length === 0) {
        return { ok: false, statusCode: 400, reason: 'Expected non-empty JSON array of execution IDs' };
      }
      const namespaces = [];
      for (const execId of obj.data) {
        if (typeof execId !== 'string' || !execId) {
          return { ok: false, statusCode: 400, reason: 'Invalid execution ID in bulk payload' };
        }
        const ns = await kestraClient.resolveExecutionNamespace(execId, tenantPrefix);
        if (!ns) {
          return { ok: false, statusCode: 404, reason: `Execution "${execId}" not found` };
        }
        namespaces.push(ns);
      }
      return { ok: true, namespaces: [...new Set(namespaces)] };
    }

    case 'execution_lookup': {
      const execId = params.executionId;
      if (!execId) return { ok: false, statusCode: 400, reason: 'Missing executionId parameter' };
      const ns = await kestraClient.resolveExecutionNamespace(execId, tenantPrefix);
      if (!ns) {
        return { ok: false, statusCode: 404, reason: `Execution "${execId}" not found` };
      }
      return { ok: true, namespaces: [ns] };
    }

    case 'query_namespace_strict': {
      const ns = extractQueryNamespace(query);
      if (!ns) {
        return { ok: true, namespaces: ['*'] };
      }
      return { ok: true, namespaces: [ns] };
    }

    case 'query_or_zip_filter': {
      const ns = extractQueryNamespace(query);
      if (ns) {
        return { ok: true, namespaces: [ns] };
      }
      return { ok: true, namespaces: null, filterZipResponse: true };
    }

    case 'stats_body': {
      const text = rawBody ? rawBody.toString('utf8').trim() : '';
      if (!text) return { ok: true, namespaces: ['*'] };
      const obj = parseJson(rawBody);
      if (!obj.ok) return { ok: true, namespaces: ['*'] };
      const ns = extractNamespaceFromStatsOrChartBody(obj.data);
      if (ns) return { ok: true, namespaces: [ns] };
      return { ok: true, namespaces: ['*'] };
    }

    case 'chart_body': {
      const text = rawBody ? rawBody.toString('utf8').trim() : '';
      if (!text) return { ok: true, namespaces: ['*'] };
      const obj = parseJson(rawBody);
      if (!obj.ok) return { ok: true, namespaces: ['*'] };

      const explicitNs = extractNamespaceFromStatsOrChartBody(obj.data);
      if (explicitNs) {
        return { ok: true, namespaces: [explicitNs] };
      }

      if (principal?.isSuperadmin) {
        return { ok: true, namespaces: ['*'] };
      }

      const patterns = getAllowedNamespacePatterns(principal, rule.resource, rule.action);
      if (patterns.length === 0) {
        return { ok: false, statusCode: 403, reason: `Missing permission ${rule.resource}:${rule.action}` };
      }
      if (patterns.includes('*')) {
        return { ok: true, namespaces: ['*'] };
      }

      const scopedFilter = buildKestraNamespaceQueryFilter(patterns);
      const patched = structuredClone(obj.data);
      if (patched && typeof patched === 'object') {
        if ('chart' in patched) {
          patched.globalFilter = patched.globalFilter && typeof patched.globalFilter === 'object' ? patched.globalFilter : {};
          patched.globalFilter.filters = Array.isArray(patched.globalFilter.filters)
            ? [...patched.globalFilter.filters, scopedFilter]
            : [scopedFilter];
        } else {
          patched.filters = Array.isArray(patched.filters)
            ? [...patched.filters, scopedFilter]
            : [scopedFilter];
        }
        return {
          ok: true,
          namespaces: null,
          rewrittenBody: Buffer.from(JSON.stringify(patched), 'utf8')
        };
      }

      return { ok: true, namespaces: ['*'] };
    }

    default:
      return { ok: false, statusCode: 403, reason: `Unsupported policy scope "${rule.scope}"` };
  }
}

function extractQueryNamespace(query) {
  if (!query || typeof query !== 'object') return null;
  if (typeof query.namespace === 'string' && query.namespace.trim()) {
    return query.namespace.trim();
  }
  for (const [k, v] of Object.entries(query)) {
    if (k.startsWith('filters[namespace]') && typeof v === 'string' && v.trim()) {
      return v.trim();
    }
  }
  return null;
}

function extractNamespaceFromStatsOrChartBody(data) {
  if (!data || typeof data !== 'object') return null;
  if (typeof data.namespace === 'string' && data.namespace.trim()) {
    return data.namespace.trim();
  }
  if (typeof data.globalFilter?.namespace === 'string' && data.globalFilter.namespace.trim()) {
    return data.globalFilter.namespace.trim();
  }
  const filters = data.globalFilter?.filters || data.filters;
  if (Array.isArray(filters)) {
    for (const f of filters) {
      if (String(f?.field || '').toLowerCase() === 'namespace' && typeof f.value === 'string' && f.value.trim()) {
        return f.value.trim();
      }
    }
  }
  return null;
}

function buildKestraNamespaceQueryFilter(patterns) {
  if (patterns.length === 1) {
    const p = patterns[0];
    if (p.endsWith('.*')) {
      return { field: 'namespace', operation: 'PREFIX', value: p.slice(0, -2) };
    }
    return { field: 'namespace', operation: 'EQUALS', value: p };
  }

  const allExact = patterns.every((p) => !p.endsWith('.*'));
  if (allExact) {
    return { field: 'namespace', operation: 'IN', value: patterns };
  }

  const regexParts = patterns.map((p) => {
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (p.endsWith('.*')) {
      const prefix = esc(p.slice(0, -2));
      return `${prefix}(?:\\..*)?`;
    }
    return esc(p);
  });
  return { field: 'namespace', operation: 'REGEX', value: `^(${regexParts.join('|')})$` };
}

function parseJson(rawBody) {
  try {
    const text = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
    const data = JSON.parse(text);
    return { ok: true, data };
  } catch {
    return { ok: false, statusCode: 400, reason: 'Invalid JSON request body' };
  }
}

function parseSingleFlowDoc(rawBody, contentType = '') {
  try {
    const text = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
    if (!text.trim()) {
      return { ok: false, statusCode: 400, reason: 'Empty flow payload' };
    }
    const doc = contentType.includes('json') ? JSON.parse(text) : yaml.load(text);
    if (!doc || typeof doc !== 'object' || typeof doc.namespace !== 'string' || !doc.namespace.trim()) {
      return { ok: false, statusCode: 400, reason: 'Flow payload must specify a valid "namespace"' };
    }
    return { ok: true, namespace: doc.namespace.trim() };
  } catch (err) {
    return { ok: false, statusCode: 400, reason: `Invalid flow YAML/JSON: ${err.message}` };
  }
}

function parseMultiFlowDocs(rawBody, contentType = '') {
  try {
    const text = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
    if (!text.trim()) {
      return { ok: false, statusCode: 400, reason: 'Empty flow payload' };
    }
    const docs = contentType.includes('json')
      ? [].concat(JSON.parse(text))
      : yaml.loadAll(text).filter(Boolean);

    if (docs.length === 0) {
      return { ok: false, statusCode: 400, reason: 'No flow documents found in payload' };
    }

    const namespaces = [];
    for (const doc of docs) {
      if (!doc || typeof doc !== 'object' || typeof doc.namespace !== 'string' || !doc.namespace.trim()) {
        return { ok: false, statusCode: 400, reason: 'Every flow document must specify a valid "namespace"' };
      }
      namespaces.push(doc.namespace.trim());
    }
    return { ok: true, namespaces: [...new Set(namespaces)] };
  } catch (err) {
    return { ok: false, statusCode: 400, reason: `Invalid YAML/JSON payload: ${err.message}` };
  }
}

function parseImportPayload(rawBody, contentType = '') {
  if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
    return { ok: false, statusCode: 400, reason: 'Empty import payload' };
  }

  // Handle multipart/form-data (Kestra UI uploads ZIP or YAML file as multipart field)
  if (contentType.includes('multipart/form-data')) {
    const boundaryMatch = contentType.match(/boundary=([^;]+)/i);
    if (!boundaryMatch) {
      return { ok: false, statusCode: 400, reason: 'Invalid multipart boundary' };
    }
    const parts = extractMultipartFiles(rawBody, boundaryMatch[1].trim().replace(/^"|"$/g, ''));
    if (parts.length === 0) {
      return { ok: false, statusCode: 400, reason: 'No file found in multipart import upload' };
    }
    const namespaces = [];
    for (const part of parts) {
      const sub = inspectImportBuffer(part.buffer, part.contentType, part.filename);
      if (!sub.ok) return sub;
      namespaces.push(...sub.namespaces);
    }
    return { ok: true, namespaces: [...new Set(namespaces)] };
  }

  return inspectImportBuffer(rawBody, contentType, '');
}

function inspectImportBuffer(buf, contentType = '', filename = '') {
  const isZip =
    contentType.includes('zip') ||
    filename.toLowerCase().endsWith('.zip') ||
    (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04);

  if (isZip) {
    try {
      const zip = new AdmZip(buf);
      const entries = zip.getEntries().filter((e) => !e.isDirectory);
      if (entries.length === 0) {
        return { ok: false, statusCode: 400, reason: 'ZIP archive contains no flow files' };
      }
      const namespaces = [];
      for (const entry of entries) {
        const name = entry.entryName.toLowerCase();
        if (!name.endsWith('.yml') && !name.endsWith('.yaml')) {
          return {
            ok: false,
            statusCode: 400,
            reason: `Unexpected non-YAML file "${entry.entryName}" in flow import ZIP`
          };
        }
        const parsed = parseMultiFlowDocs(entry.getData(), 'application/x-yaml');
        if (!parsed.ok) return parsed;
        namespaces.push(...parsed.namespaces);
      }
      return { ok: true, namespaces: [...new Set(namespaces)] };
    } catch (err) {
      return { ok: false, statusCode: 400, reason: `Invalid ZIP archive: ${err.message}` };
    }
  }

  return parseMultiFlowDocs(buf, contentType);
}

function extractMultipartFiles(bodyBuffer, boundary) {
  const sep = Buffer.from(`--${boundary}`);
  const parts = [];
  let start = bodyBuffer.indexOf(sep);

  while (start !== -1) {
    start += sep.length;
    if (bodyBuffer[start] === 0x2d && bodyBuffer[start + 1] === 0x2d) break; // --
    if (bodyBuffer[start] === 0x0d && bodyBuffer[start + 1] === 0x0a) start += 2;

    const next = bodyBuffer.indexOf(sep, start);
    if (next === -1) break;

    const partSlice = bodyBuffer.subarray(start, next - 2); // strip trailing CRLF
    const headerEnd = partSlice.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd !== -1) {
      const headerStr = partSlice.subarray(0, headerEnd).toString('utf8');
      const content = partSlice.subarray(headerEnd + 4);
      const filenameMatch = headerStr.match(/filename="([^"]+)"/i);
      const ctMatch = headerStr.match(/content-type:\s*([^\r\n]+)/i);
      if (filenameMatch || content.length > 0) {
        parts.push({
          filename: filenameMatch ? filenameMatch[1] : '',
          contentType: ctMatch ? ctMatch[1].trim() : '',
          buffer: content
        });
      }
    }

    start = next;
  }

  return parts;
}
