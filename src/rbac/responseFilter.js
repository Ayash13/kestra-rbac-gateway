import AdmZip from 'adm-zip';
import yaml from 'js-yaml';
import { can } from './evaluator.js';

/**
 * Filters upstream JSON search/list payloads so users only see resources
 * belonging to namespaces they have permission to read.
 */
export function filterJsonResponse({ principal, resource, action, filterType, payload }) {
  if (!principal || principal.isSuperadmin) {
    return payload;
  }

  if (filterType === 'string_namespaces' && Array.isArray(payload)) {
    return payload.filter((ns) => typeof ns === 'string' && can(principal, resource, action, ns).allowed);
  }

  if (filterType === 'namespaces') {
    if (Array.isArray(payload)) {
      return payload.filter((item) => {
        const ns = typeof item === 'string' ? item : item?.id || item?.namespace;
        return ns && can(principal, resource, action, ns).allowed;
      });
    }
    if (payload && Array.isArray(payload.results)) {
      const filtered = payload.results.filter((item) => {
        const ns = typeof item === 'string' ? item : item?.id || item?.namespace;
        return ns && can(principal, resource, action, ns).allowed;
      });
      return { ...payload, results: filtered, total: filtered.length };
    }
    return payload;
  }

  if (filterType === 'paged_namespace') {
    if (Array.isArray(payload)) {
      return payload.filter((item) => {
        const ns = extractItemNamespace(item);
        return ns && can(principal, resource, action, ns).allowed;
      });
    }
    if (payload && Array.isArray(payload.results)) {
      const filtered = payload.results.filter((item) => {
        const ns = extractItemNamespace(item);
        return ns && can(principal, resource, action, ns).allowed;
      });
      return { ...payload, results: filtered, total: filtered.length };
    }
  }

  return payload;
}

/**
 * Filters exported ZIP archives of YAML flows so unauthorized namespace entries are removed.
 */
export function filterZipExportResponse({ principal, resource, action, zipBuffer }) {
  if (!principal || principal.isSuperadmin) {
    return zipBuffer;
  }

  const inputZip = new AdmZip(zipBuffer);
  const outputZip = new AdmZip();

  for (const entry of inputZip.getEntries()) {
    if (entry.isDirectory) continue;
    const raw = entry.getData();
    try {
      const doc = yaml.load(raw.toString('utf8'));
      const ns = doc?.namespace;
      if (typeof ns === 'string' && can(principal, resource, action, ns).allowed) {
        outputZip.addFile(entry.entryName, raw);
      }
    } catch {
      // Drop malformed entries rather than leaking unverified content
    }
  }

  return outputZip.toBuffer();
}

function extractItemNamespace(item) {
  if (!item || typeof item !== 'object') return null;
  if (typeof item.namespace === 'string') return item.namespace;
  if (item.abstractTrigger && typeof item.namespace === 'string') return item.namespace;
  if (item.triggerContext && typeof item.triggerContext.namespace === 'string') {
    return item.triggerContext.namespace;
  }
  if (item.execution && typeof item.execution.namespace === 'string') {
    return item.execution.namespace;
  }
  return null;
}
