(() => {
  if (window.__krgBridgeLoaded) return;
  window.__krgBridgeLoaded = true;

  const LOCK_SVG =
    '<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true">' +
    '<path d="M5 7V5a3 3 0 1 1 6 0v2h1a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 12 15H4a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 4 7h1Zm1.5 0h3V5a1.5 1.5 0 1 0-3 0v2Z"/>' +
    '</svg>';

  const SHIELD_SVG =
    '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3z"/>' +
    '<rect x="9" y="11" width="6" height="5" rx="1"/>' +
    '<path d="M10.5 11V9.5a1.5 1.5 0 1 1 3 0V11"/>' +
    '</svg>';

  const style = document.createElement('style');
  style.textContent = `
    .krg-bar {
      position: fixed;
      inset-block-end: 12px;
      inset-inline-start: 50%;
      transform: translateX(-50%);
      z-index: 99990;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 5px 12px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.92);
      color: #f8fafc;
      border: 1px solid rgba(148, 163, 184, 0.28);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
      font: 500 12px/1.3 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      backdrop-filter: blur(8px);
      max-inline-size: calc(100vw - 28px);
    }
    .krg-bar__meta {
      display: flex;
      flex-direction: column;
      gap: 1px;
      min-inline-size: 0;
    }
    .krg-bar__email {
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-inline-size: 200px;
    }
    .krg-bar__roles {
      font-size: 11px;
      color: #94a3b8;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-inline-size: 220px;
    }
    .krg-bar__btn {
      appearance: none;
      border: 1px solid rgba(148, 163, 184, 0.35);
      background: rgba(30, 41, 59, 0.9);
      color: #f8fafc;
      padding: 5px 10px;
      border-radius: 999px;
      font: 600 12px/1.2 inherit;
      cursor: pointer;
      text-decoration: none;
      white-space: nowrap;
    }
    .krg-bar__btn:hover { background: rgba(51, 65, 85, 0.95); }
    .krg-bar__btn--primary {
      background: #4f46e5;
      border-color: #6366f1;
    }
    .krg-bar__btn--primary:hover { background: #4338ca; }

    /* Proactive Soft-Lock styling */
    .krg-locked {
      opacity: 0.48 !important;
      cursor: not-allowed !important;
      position: relative;
      filter: grayscale(0.35);
    }
    .krg-lock-badge {
      display: inline-flex;
      align-items: center;
      margin-inline-start: 6px;
      color: #fbbf24;
      vertical-align: middle;
      pointer-events: none;
    }

    /* Centered native modal dialog */
    dialog.krg-dialog {
      border: 1px solid rgba(148, 163, 184, 0.25);
      border-radius: 16px;
      background: #0f172a;
      color: #f8fafc;
      padding: 0;
      inline-size: min(440px, calc(100vw - 32px));
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
      font: 400 14px/1.5 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    dialog.krg-dialog:modal {
      overscroll-behavior: contain;
    }
    dialog.krg-dialog::backdrop {
      background: rgba(2, 6, 23, 0.62);
      backdrop-filter: blur(5px);
      overflow: hidden;
      overscroll-behavior: contain;
    }
    dialog.krg-dialog[open] {
      display: block;
      animation: krg-pop 0.16s ease-out;
    }
    @keyframes krg-pop {
      from { opacity: 0; transform: scale(0.96) translateY(4px); }
      to { opacity: 1; transform: scale(1) translateY(0); }
    }
    .krg-dialog__body {
      padding: 24px 24px 20px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 10px;
    }
    .krg-dialog__icon {
      inline-size: 52px;
      block-size: 52px;
      border-radius: 14px;
      display: grid;
      place-items: center;
      background: rgba(245, 158, 11, 0.14);
      border: 1px solid rgba(245, 158, 11, 0.35);
      color: #fbbf24;
    }
    .krg-dialog__title {
      margin: 4px 0 0;
      font-size: 18px;
      font-weight: 700;
      color: #f8fafc;
    }
    .krg-dialog__msg {
      margin: 0;
      color: #cbd5e1;
      font-size: 14px;
    }
    .krg-dialog__pill {
      display: inline-block;
      margin-block-start: 4px;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(99, 102, 241, 0.16);
      border: 1px solid rgba(99, 102, 241, 0.35);
      color: #c7d2fe;
      font: 600 12px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace;
      word-break: break-word;
    }
    .krg-dialog__role {
      font-size: 12px;
      color: #94a3b8;
    }
    .krg-dialog__footer {
      display: flex;
      justify-content: center;
      gap: 10px;
      padding: 14px 24px 20px;
    }
    .krg-dialog__btn {
      appearance: none;
      border: 1px solid rgba(148, 163, 184, 0.3);
      background: #1e293b;
      color: #f8fafc;
      padding: 8px 20px;
      border-radius: 9px;
      font: 600 13px/1.2 inherit;
      cursor: pointer;
    }
    .krg-dialog__btn:hover { background: #334155; }
    .krg-dialog__btn--primary {
      background: #4f46e5;
      border-color: #6366f1;
    }
    .krg-dialog__btn--primary:hover { background: #4338ca; }

    /* Centered Seamless Page-Level Route Guard Overlay */
    .krg-route-guard {
      position: fixed;
      inset: 0;
      z-index: 99980;
      display: grid;
      place-items: center;
      padding: 20px;
      background: rgba(11, 16, 32, 0.78);
      backdrop-filter: blur(8px);
      font: 400 14px/1.5 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .krg-route-guard__card {
      inline-size: min(460px, 100%);
      background: #0f172a;
      border: 1px solid rgba(148, 163, 184, 0.28);
      border-radius: 16px;
      padding: 28px 24px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
    }

    /* Suppress Kestra's redundant raw error alert when our RBAC modal handles a gateway 403 */
    body.krg-suppress-native-alert .el-notification--error,
    body.krg-suppress-native-alert .el-message--error {
      display: none !important;
    }

    @media (prefers-reduced-motion: reduce) {
      dialog.krg-dialog[open] { animation: none; }
    }
  `;
  document.head.appendChild(style);

  // --- Client-Side RBAC Mirror (UX only; server enforces all real checks) ---
  function matchNamespace(pattern, target) {
    if (!pattern) return false;
    if (pattern === '*') return true;
    if (!target) return false;
    if (pattern.endsWith('.*')) {
      const prefix = pattern.slice(0, -2);
      return target === prefix || target.startsWith(prefix + '.');
    }
    return pattern === target;
  }

  function canClient(resource, action, targetNs = null) {
    const p = window.__krgPrincipal;
    if (!p) return true;
    if (p.isSuperadmin) return true;
    const perm = resource + ':' + action;
    for (const b of p.bindings || []) {
      if (!(b.permissions || []).includes(perm)) continue;
      if (targetNs === null) return true;
      if (targetNs === '*') {
        if (b.namespacePattern === '*') return true;
        continue;
      }
      if (matchNamespace(b.namespacePattern, targetNs)) return true;
    }
    return false;
  }

  function formatRoleSummary() {
    const p = window.__krgPrincipal;
    if (!p) return '';
    if (p.isSuperadmin) return 'Superadmin (*)';
    if (!p.bindings || p.bindings.length === 0) return 'No assigned roles';
    return p.bindings.map((b) => b.roleName + '@' + b.namespacePattern).join(', ');
  }

  function getRouteContext(pathname = window.location.pathname) {
    const p = pathname.replace(/^\/ui\/main/, '').replace(/^\/ui/, '');
    let m;
    if ((m = p.match(/^\/flows\/edit\/([^/]+)\/([^/]+)/))) {
      return { section: 'flows', namespace: decodeURIComponent(m[1]), flowId: decodeURIComponent(m[2]) };
    }
    if (p.startsWith('/flows/new') || p.startsWith('/flows/add')) {
      return { section: 'flows_create', namespace: null };
    }
    if (p.startsWith('/flows')) {
      return { section: 'flows', namespace: null };
    }
    if ((m = p.match(/^\/executions\/([^/]+)\/([^/]+)/))) {
      return { section: 'executions', namespace: decodeURIComponent(m[1]), flowId: decodeURIComponent(m[2]) };
    }
    if (p.startsWith('/executions')) {
      return { section: 'executions', namespace: null };
    }
    if ((m = p.match(/^\/namespaces\/edit\/([^/]+)\/kv/))) {
      return { section: 'kv', namespace: decodeURIComponent(m[1]) };
    }
    if ((m = p.match(/^\/namespaces\/edit\/([^/]+)\/files/))) {
      return { section: 'namespace_files', namespace: decodeURIComponent(m[1]) };
    }
    if ((m = p.match(/^\/namespaces\/edit\/([^/]+)/))) {
      return { section: 'namespaces', namespace: decodeURIComponent(m[1]) };
    }
    if (p.startsWith('/kv')) return { section: 'kv', namespace: null };
    if (p.startsWith('/namespaces')) return { section: 'namespaces', namespace: null };
    if (p.startsWith('/triggers')) return { section: 'triggers', namespace: null };
    if (p.startsWith('/logs')) return { section: 'logs', namespace: null };
    if (p.startsWith('/dashboards')) return { section: 'dashboards', namespace: null };
    if (p.startsWith('/blueprints')) return { section: 'blueprints', namespace: null };
    if (p.startsWith('/plugins')) return { section: 'plugins', namespace: null };
    if (p.startsWith('/templates')) return { section: 'templates', namespace: null };
    return { section: 'other', namespace: null };
  }

  // --- Centered Native <dialog> Blocker (Deduplicated) ---
  let dialogEl = null;
  let suppressTimer = null;

  function suppressNativeKestraErrorBrief() {
    if (!document.body) return;
    document.body.classList.add('krg-suppress-native-alert');
    clearTimeout(suppressTimer);
    suppressTimer = setTimeout(() => {
      document.body.classList.remove('krg-suppress-native-alert');
    }, 1500);
  }

  function ensureDialog() {
    if (dialogEl && dialogEl.isConnected) return dialogEl;
    dialogEl = document.createElement('dialog');
    dialogEl.id = 'krg-denied-dialog';
    dialogEl.className = 'krg-dialog';
    dialogEl.setAttribute('closedby', 'any');
    dialogEl.setAttribute('aria-labelledby', 'krg-denied-title');

    dialogEl.innerHTML =
      '<div class="krg-dialog__body">' +
        '<div class="krg-dialog__icon">' + SHIELD_SVG + '</div>' +
        '<h1 id="krg-denied-title" class="krg-dialog__title">Access Restricted</h1>' +
        '<p id="krg-denied-msg" class="krg-dialog__msg"></p>' +
        '<span id="krg-denied-pill" class="krg-dialog__pill" hidden></span>' +
        '<div id="krg-denied-role" class="krg-dialog__role"></div>' +
      '</div>' +
      '<form method="dialog" class="krg-dialog__footer">' +
        '<button value="close" class="krg-dialog__btn krg-dialog__btn--primary" autofocus>Got it</button>' +
      '</form>';

    dialogEl.addEventListener('close', () => {
      dialogEl.returnValue = '';
    });

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e) => {
        const r = dialogEl.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      dialogEl.addEventListener('pointerdown', (e) => { pressedOutside = isOutside(e); });
      dialogEl.addEventListener('pointerup', (e) => { if (pressedOutside && isOutside(e)) dialogEl.close(); });
    }

    document.body.appendChild(dialogEl);
    return dialogEl;
  }

  function showBlockedModal({ title = 'Access Restricted', message, requirement = null }) {
    if (!document.body) return;
    suppressNativeKestraErrorBrief();
    const dlg = ensureDialog();
    dlg.querySelector('#krg-denied-title').textContent = title;
    dlg.querySelector('#krg-denied-msg').textContent = message;

    const pill = dlg.querySelector('#krg-denied-pill');
    if (requirement) {
      pill.textContent = 'Requires ' + requirement;
      pill.hidden = false;
    } else {
      pill.hidden = true;
    }

    const roleStr = formatRoleSummary();
    dlg.querySelector('#krg-denied-role').textContent = roleStr ? 'Current access: ' + roleStr : '';

    if (!dlg.open) {
      dlg.showModal();
    }
  }

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  // --- Seamless Route-Level Access Guard ---
  let routeGuardEl = null;

  function checkRouteAccess() {
    if (!window.__krgPrincipal || !document.body) return;
    const ctx = getRouteContext();
    let denied = null;

    if (ctx.section === 'kv' && !canClient('KV_STORE', 'READ', ctx.namespace)) {
      denied = { perm: 'KV_STORE:READ', ns: ctx.namespace, label: 'KV Store' };
    } else if (ctx.section === 'flows_create' && !canClient('FLOWS', 'CREATE', null)) {
      denied = { perm: 'FLOWS:CREATE', ns: null, label: 'Create Flow' };
    } else if (ctx.section === 'flows' && ctx.namespace && !canClient('FLOWS', 'READ', ctx.namespace)) {
      denied = { perm: 'FLOWS:READ', ns: ctx.namespace, label: 'Namespace "' + ctx.namespace + '"' };
    } else if (ctx.section === 'executions' && ctx.namespace && !canClient('EXECUTIONS', 'READ', ctx.namespace)) {
      denied = { perm: 'EXECUTIONS:READ', ns: ctx.namespace, label: 'Executions in "' + ctx.namespace + '"' };
    } else if (ctx.section === 'namespace_files' && !canClient('NAMESPACE_FILES', 'READ', ctx.namespace)) {
      denied = { perm: 'NAMESPACE_FILES:READ', ns: ctx.namespace, label: 'Namespace Files' };
    } else if (ctx.section === 'namespaces' && ctx.namespace && !canClient('NAMESPACES', 'READ', ctx.namespace)) {
      denied = { perm: 'NAMESPACES:READ', ns: ctx.namespace, label: 'Namespace "' + ctx.namespace + '"' };
    } else if (ctx.section === 'blueprints' && !canClient('BLUEPRINTS', 'READ', null)) {
      denied = { perm: 'BLUEPRINTS:READ', ns: null, label: 'Blueprints' };
    } else if (ctx.section === 'plugins' && !canClient('PLUGINS', 'READ', null)) {
      denied = { perm: 'PLUGINS:READ', ns: null, label: 'Plugins' };
    }

    if (!denied) {
      if (routeGuardEl) {
        routeGuardEl.remove();
        routeGuardEl = null;
      }
      return;
    }

    if (!routeGuardEl) {
      routeGuardEl = document.createElement('section');
      routeGuardEl.id = 'krg-route-guard';
      routeGuardEl.className = 'krg-route-guard';
      routeGuardEl.setAttribute('aria-label', 'Restricted section');
      document.body.appendChild(routeGuardEl);
    }
    suppressNativeKestraErrorBrief();
    if (dialogEl && dialogEl.open) {
      dialogEl.close();
    }

    const scopeSuffix = denied.ns ? ' on "' + denied.ns + '"' : '';
    routeGuardEl.innerHTML =
      '<div class="krg-route-guard__card">' +
        '<div class="krg-dialog__icon">' + SHIELD_SVG + '</div>' +
        '<h1 class="krg-dialog__title">' + escapeHtml(denied.label) + ' is Restricted</h1>' +
        '<p class="krg-dialog__msg">Your role does not have permission to view this section.</p>' +
        '<span class="krg-dialog__pill">Requires ' + escapeHtml(denied.perm + scopeSuffix) + '</span>' +
        '<div class="krg-dialog__role">Current access: ' + escapeHtml(formatRoleSummary()) + '</div>' +
        '<div class="krg-dialog__footer">' +
          '<button type="button" id="krg-rg-back" class="krg-dialog__btn">Go Back</button>' +
          '<a href="/ui/main/flows" class="krg-dialog__btn krg-dialog__btn--primary" style="text-decoration:none;">Go to Flows</a>' +
        '</div>' +
      '</div>';

    const backBtn = routeGuardEl.querySelector('#krg-rg-back');
    if (backBtn) backBtn.addEventListener('click', () => window.history.back());
  }

  // --- Proactive Button & Nav Soft-Locking ---
  const lockedHandlerMap = new WeakMap();

  function applySoftLock(el, perm, ns, actionLabel) {
    const scopeSuffix = ns ? ' on "' + ns + '"' : '';
    const requirement = perm + scopeSuffix;

    if (el.dataset.krgLocked === requirement) return;
    clearSoftLock(el);

    el.dataset.krgLocked = requirement;
    el.classList.add('krg-locked');
    el.setAttribute('aria-disabled', 'true');
    el.dataset.krgOrigTitle = el.getAttribute('title') || '';
    el.setAttribute('title', 'Restricted: requires ' + requirement);

    if (!el.querySelector('.krg-lock-badge')) {
      const badge = document.createElement('span');
      badge.className = 'krg-lock-badge';
      badge.innerHTML = LOCK_SVG;
      el.appendChild(badge);
    }

    const handler = (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      e.stopPropagation();
      showBlockedModal({
        title: actionLabel + ' Restricted',
        message: 'Your role does not permit "' + actionLabel + '" here.',
        requirement
      });
    };
    lockedHandlerMap.set(el, handler);
    el.addEventListener('click', handler, true);
  }

  function clearSoftLock(el) {
    if (!el.dataset.krgLocked) return;
    delete el.dataset.krgLocked;
    el.classList.remove('krg-locked');
    el.removeAttribute('aria-disabled');
    if (el.dataset.krgOrigTitle) {
      el.setAttribute('title', el.dataset.krgOrigTitle);
    } else {
      el.removeAttribute('title');
    }
    delete el.dataset.krgOrigTitle;
    const badge = el.querySelector('.krg-lock-badge');
    if (badge) badge.remove();
    const handler = lockedHandlerMap.get(el);
    if (handler) {
      el.removeEventListener('click', handler, true);
      lockedHandlerMap.delete(el);
    }
  }

  function inferButtonRequirement(el, ctx) {
    if (el.closest('.krg-bar, .krg-dialog, .krg-route-guard')) return null;

    if (el.tagName === 'A') {
      const href = el.getAttribute('href') || '';
      if (href.includes('/kv') && !canClient('KV_STORE', 'READ', ctx.namespace)) {
        return { perm: 'KV_STORE:READ', ns: ctx.namespace, label: 'KV Store' };
      }
      if ((href.includes('/flows/new') || href.includes('/flows/add')) && !canClient('FLOWS', 'CREATE', null)) {
        return { perm: 'FLOWS:CREATE', ns: null, label: 'Create Flow' };
      }
      if (href.includes('/blueprints') && !canClient('BLUEPRINTS', 'READ', null)) {
        return { perm: 'BLUEPRINTS:READ', ns: null, label: 'Blueprints' };
      }
      return null;
    }

    const rawText = (el.getAttribute('aria-label') || el.innerText || el.textContent || '')
      .trim()
      .replace(/\s+/g, ' ');
    if (!rawText || rawText.length > 40) return null;
    const lower = rawText.toLowerCase();

    if (lower === 'execute' || lower === 'run' || lower === 'trigger') {
      if (!canClient('EXECUTIONS', 'CREATE', ctx.namespace)) {
        return { perm: 'EXECUTIONS:CREATE', ns: ctx.namespace, label: rawText };
      }
    }

    if (
      lower === 'kill' ||
      lower === 'pause' ||
      lower === 'resume' ||
      lower === 'restart' ||
      lower === 'replay' ||
      lower === 'change status' ||
      lower === 'change state'
    ) {
      if (!canClient('EXECUTIONS', 'UPDATE', ctx.namespace)) {
        return { perm: 'EXECUTIONS:UPDATE', ns: ctx.namespace, label: rawText };
      }
    }

    if (lower === 'save') {
      if (ctx.section === 'flows' && !canClient('FLOWS', 'UPDATE', ctx.namespace)) {
        return { perm: 'FLOWS:UPDATE', ns: ctx.namespace, label: 'Save Flow' };
      }
      if (ctx.section === 'dashboards' && !canClient('DASHBOARDS', 'UPDATE', '*')) {
        return { perm: 'DASHBOARDS:UPDATE', ns: '*', label: 'Save Dashboard' };
      }
    }

    if (lower === 'create' || lower === 'new flow' || lower === 'import') {
      if ((ctx.section === 'flows' || ctx.section === 'flows_create') && !canClient('FLOWS', 'CREATE', ctx.namespace)) {
        return { perm: 'FLOWS:CREATE', ns: ctx.namespace, label: rawText };
      }
      if (ctx.section === 'kv' && !canClient('KV_STORE', 'CREATE', ctx.namespace)) {
        return { perm: 'KV_STORE:CREATE', ns: ctx.namespace, label: rawText };
      }
      if (ctx.section === 'namespaces' && !canClient('NAMESPACES', 'CREATE', ctx.namespace)) {
        return { perm: 'NAMESPACES:CREATE', ns: ctx.namespace, label: rawText };
      }
    }

    if (lower === 'delete' || lower === 'delete flow') {
      if (ctx.section === 'flows' && !canClient('FLOWS', 'DELETE', ctx.namespace)) {
        return { perm: 'FLOWS:DELETE', ns: ctx.namespace, label: rawText };
      }
      if (ctx.section === 'executions' && !canClient('EXECUTIONS', 'DELETE', ctx.namespace)) {
        return { perm: 'EXECUTIONS:DELETE', ns: ctx.namespace, label: rawText };
      }
      if (ctx.section === 'kv' && !canClient('KV_STORE', 'DELETE', ctx.namespace)) {
        return { perm: 'KV_STORE:DELETE', ns: ctx.namespace, label: rawText };
      }
    }

    return null;
  }

  let scanTimer = null;
  function scheduleUiScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scanAndLockUi, 80);
  }

  function scanAndLockUi() {
    if (!window.__krgPrincipal || !document.body) return;
    checkRouteAccess();
    if (window.__krgPrincipal.isSuperadmin) return;

    const ctx = getRouteContext();
    const candidates = document.querySelectorAll('button, a[href]');
    for (const el of candidates) {
      const req = inferButtonRequirement(el, ctx);
      if (req) {
        applySoftLock(el, req.perm, req.ns, req.label);
      } else if (el.dataset.krgLocked) {
        clearSoftLock(el);
      }
    }
  }

  const origPushState = history.pushState.bind(history);
  const origReplaceState = history.replaceState.bind(history);
  history.pushState = function (...args) {
    const res = origPushState(...args);
    scheduleUiScan();
    return res;
  };
  history.replaceState = function (...args) {
    const res = origReplaceState(...args);
    scheduleUiScan();
    return res;
  };
  window.addEventListener('popstate', scheduleUiScan);

  // --- Network Fallback Interception (Server-Side 401/403) ---
  function handleServer403Payload(data) {
    // If the centered route-guard overlay is already explaining why this page is restricted,
    // avoid stacking a second modal on top of it.
    if (routeGuardEl && routeGuardEl.isConnected) {
      suppressNativeKestraErrorBrief();
      return;
    }
    const reason = data?.reason || data?.error || 'You do not have permission for this action.';
    const requirement = data?.resource && data?.action ? data.resource + ':' + data.action : null;
    showBlockedModal({
      title: 'Action Blocked by RBAC',
      message: reason,
      requirement
    });
  }

  const origFetch = window.fetch.bind(window);
  window.fetch = async function krgFetch(...args) {
    const res = await origFetch(...args);
    if (res.status === 401 && !String(args[0]).includes('/auth/')) {
      window.location.assign('/auth/login?next=' + encodeURIComponent(window.location.pathname + window.location.search));
      return res;
    }
    if (res.status === 403) {
      try {
        const clone = res.clone();
        const data = await clone.json();
        handleServer403Payload(data);
      } catch {
        handleServer403Payload(null);
      }
    }
    return res;
  };

  const origXhrOpen = XMLHttpRequest.prototype.open;
  const origXhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (...args) {
    this.__krgUrl = args[1] || '';
    return origXhrOpen.apply(this, args);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    this.addEventListener('load', () => {
      if (this.status === 401 && !String(this.__krgUrl).includes('/auth/')) {
        window.location.assign('/auth/login?next=' + encodeURIComponent(window.location.pathname + window.location.search));
      } else if (this.status === 403) {
        try {
          handleServer403Payload(JSON.parse(this.responseText));
        } catch {
          handleServer403Payload(null);
        }
      }
    });
    return origXhrSend.apply(this, args);
  };

  // --- Mount Gateway Session Bar + Observer ---
  async function bootstrap() {
    try {
      const res = await origFetch('/auth/me', { credentials: 'same-origin' });
      if (!res.ok) return;
      const user = await res.json();
      window.__krgPrincipal = user;

      const bar = document.createElement('aside');
      bar.className = 'krg-bar';
      bar.setAttribute('aria-label', 'RBAC Gateway Session');

      const meta = document.createElement('div');
      meta.className = 'krg-bar__meta';

      const emailEl = document.createElement('span');
      emailEl.className = 'krg-bar__email';
      emailEl.textContent = user.email;

      const rolesEl = document.createElement('span');
      rolesEl.className = 'krg-bar__roles';
      rolesEl.textContent = formatRoleSummary();

      meta.append(emailEl, rolesEl);
      bar.appendChild(meta);

      const canAdmin =
        user.isSuperadmin ||
        (user.bindings || []).some((b) => (b.permissions || []).includes('GATEWAY_ADMIN:READ'));

      if (canAdmin) {
        const adminLink = document.createElement('a');
        adminLink.href = '/gw-admin';
        adminLink.className = 'krg-bar__btn krg-bar__btn--primary';
        adminLink.textContent = 'RBAC Admin';
        bar.appendChild(adminLink);
      }

      const logoutBtn = document.createElement('button');
      logoutBtn.type = 'button';
      logoutBtn.className = 'krg-bar__btn';
      logoutBtn.textContent = 'Sign Out';
      logoutBtn.addEventListener('click', async () => {
        await origFetch('/auth/logout', { method: 'POST', credentials: 'same-origin' });
        window.location.assign('/auth/login');
      });
      bar.appendChild(logoutBtn);

      document.body.appendChild(bar);

      const observer = new MutationObserver(scheduleUiScan);
      observer.observe(document.body, { childList: true, subtree: true });
      scanAndLockUi();
    } catch {
      // Ignore bar mount errors
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
  } else {
    bootstrap();
  }
})();
