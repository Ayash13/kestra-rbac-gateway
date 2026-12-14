import { can, canAllNamespaces } from './evaluator.js';
import { matchPolicy } from './policyTable.js';
import { resolveTargetNamespaces } from './resolver.js';

/**
 * Evaluates full RBAC policy for an incoming Kestra `/api/v1/*` request.
 * Writes an audit log entry for every decision and returns:
 *   { allowed: true, matched, resolution }
 *   OR { allowed: false, statusCode, reason, matched }
 */
export async function authorizeKestraApiRequest({
  req,
  rawBody,
  repos,
  kestraClient,
  tenant = 'main'
}) {
  const pathname = req.url.split('?')[0];
  const matched = matchPolicy(req.method, pathname, tenant);

  if (!matched) {
    const reason = `Unmapped Kestra API route (${req.method} ${pathname}) denied by fail-closed policy`;
    recordAudit(repos, req, {
      resource: 'UNKNOWN',
      action: req.method,
      decision: 'DENY',
      statusCode: 403,
      reason
    });
    return { allowed: false, statusCode: 403, reason, matched: null };
  }

  const { rule, params, tenantPrefix } = matched;

  if (rule.deny) {
    const reason = rule.reason || 'Endpoint is blocked by gateway policy';
    recordAudit(repos, req, {
      resource: rule.resource,
      action: rule.action,
      decision: 'DENY',
      statusCode: 403,
      reason
    });
    return { allowed: false, statusCode: 403, reason, matched };
  }

  if (rule.authOnly) {
    return { allowed: true, matched, resolution: { ok: true, namespaces: null } };
  }

  const resolution = await resolveTargetNamespaces({
    principal: req.principal,
    rule,
    params,
    query: req.query || {},
    rawBody,
    contentType: req.headers['content-type'] || '',
    tenantPrefix,
    kestraClient
  });

  if (!resolution.ok) {
    recordAudit(repos, req, {
      resource: rule.resource,
      action: rule.action,
      decision: 'DENY',
      statusCode: resolution.statusCode,
      reason: resolution.reason
    });
    return {
      allowed: false,
      statusCode: resolution.statusCode,
      reason: resolution.reason,
      matched
    };
  }

  const decision = evaluateRulePermissions(req.principal, rule, resolution.namespaces);
  const targetNsStr = resolution.namespaces ? resolution.namespaces.join(',') : null;

  if (!decision.allowed) {
    recordAudit(repos, req, {
      resource: rule.resource,
      action: rule.action,
      targetNamespace: targetNsStr,
      decision: 'DENY',
      statusCode: 403,
      reason: decision.reason
    });
    return {
      allowed: false,
      statusCode: 403,
      reason: decision.reason,
      matched
    };
  }

  // Audit all mutating calls and sensitive reads (KV / secrets / exports)
  const shouldAuditAllow =
    req.method !== 'GET' ||
    rule.resource === 'KV_STORE' ||
    rule.scope === 'query_or_zip_filter';

  if (shouldAuditAllow) {
    recordAudit(repos, req, {
      resource: rule.resource,
      action: rule.action,
      targetNamespace: targetNsStr,
      decision: 'ALLOW',
      statusCode: 200,
      reason: decision.reason
    });
  }

  return { allowed: true, matched, resolution };
}

function evaluateRulePermissions(principal, rule, namespaces) {
  const checkSingleAction = (action) => {
    if (namespaces === null) {
      return can(principal, rule.resource, action, null);
    }
    return canAllNamespaces(principal, rule.resource, action, namespaces);
  };

  if (Array.isArray(rule.anyAction) && rule.anyAction.length > 0) {
    let lastDenied = null;
    for (const act of rule.anyAction) {
      const res = checkSingleAction(act);
      if (res.allowed) return res;
      lastDenied = res;
    }
    return lastDenied || { allowed: false, reason: `Missing ${rule.resource} permission` };
  }

  const primary = checkSingleAction(rule.action);
  if (!primary.allowed) return primary;

  if (Array.isArray(rule.alsoRequire)) {
    for (const extraAction of rule.alsoRequire) {
      const extra = checkSingleAction(extraAction);
      if (!extra.allowed) return extra;
    }
  }

  return primary;
}

function recordAudit(repos, req, details) {
  try {
    repos.auditLogs.insert({
      principalType: req.principal?.type || 'anonymous',
      userId: req.principal?.userId ?? null,
      userEmail: req.principal?.email ?? null,
      method: req.method,
      path: req.url.split('?')[0],
      resource: details.resource,
      action: details.action,
      targetNamespace: details.targetNamespace ?? null,
      decision: details.decision,
      statusCode: details.statusCode,
      reason: details.reason,
      ipAddress: req.ip
    });
  } catch {
    // Do not break request lifecycle if audit logging fails
  }
}
