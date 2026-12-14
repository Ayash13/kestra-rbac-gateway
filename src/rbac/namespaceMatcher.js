const VALID_PATTERN_RE = /^(\*|[a-zA-Z0-9_-]+(\.[a-zA-Z0-9_-]+)*(\.\*)?)$/;

export function isValidNamespacePattern(pattern) {
  return typeof pattern === 'string' && VALID_PATTERN_RE.test(pattern);
}

export function matchNamespace(pattern, target) {
  if (typeof pattern !== 'string' || !pattern) return false;
  if (pattern === '*') return true;
  if (typeof target !== 'string' || !target) return false;

  if (pattern.endsWith('.*')) {
    const prefix = pattern.slice(0, -2);
    return target === prefix || target.startsWith(`${prefix}.`);
  }

  return pattern === target;
}
