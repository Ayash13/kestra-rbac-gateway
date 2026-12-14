(() => {
  if (window.__krgBridgeLoaded) return;
  window.__krgBridgeLoaded = true;

  const LOCK_SVG =
    '<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true">' +
    '<path d="M5 7V5a3 3 0 1 1 6 0v2h1a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 12 15H4a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 4 7h1Zm1.5 0h3V5a1.5 1.5 0 1 0-3 0v2Z"/>' +
    '</svg>';

  const SHIELD_SVG =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3z"/>' +
    '<rect x="9" y="11" width="6" height="5" rx="1"/>' +
    '<path d="M10.5 11V9.5a1.5 1.5 0 1 1 3 0V11"/>' +
    '</svg>';

  // --- Shared shadcn Neutral Zinc Theme (Light & Dark synced with Gateway + Kestra) ---
  const mql = window.matchMedia('(prefers-color-scheme: dark)');

  function resolveBridgeTheme() {
    try {
      const gw = localStorage.getItem('color-scheme');
      if (gw === 'light' || gw === 'dark') return gw;
      const kt = localStorage.getItem('theme');
      if (kt === 'light') return 'light';
      if (kt === 'dark' || kt === 'dark-2') return 'dark';
    } catch {}
    if (document.documentElement.classList.contains('dark')) return 'dark';
    if (document.documentElement.classList.contains('light')) return 'light';
    return mql.matches ? 'dark' : 'light';
  }

  function syncThemeAttr() {
    document.documentElement.dataset.krgTheme = resolveBridgeTheme();
  }

  const style = document.createElement('style');
  style.textContent = `
    :root {
      --krg-bg: #ffffff;
      --krg-fg: #09090b;
      --krg-muted: #f4f4f5;
      --krg-muted-fg: #71717a;
      --krg-border: #e4e4e7;
      --krg-primary: #18181b;
      --krg-primary-fg: #fafafa;
      --krg-backdrop: rgba(9, 9, 11, 0.45);
      --krg-guard-bg: rgba(255, 255, 255, 0.72);
      --krg-shadow: 0 16px 40px rgba(0, 0, 0, 0.14);
      --krg-radius: 0.5rem;
    }
    :root[data-krg-theme="dark"] {
      --krg-bg: #09090b;
      --krg-fg: #fafafa;
      --krg-muted: #18181b;
      --krg-muted-fg: #a1a1aa;
      --krg-border: #27272a;
      --krg-primary: #fafafa;
      --krg-primary-fg: #18181b;
      --krg-backdrop: rgba(0, 0, 0, 0.62);
      --krg-guard-bg: rgba(9, 9, 11, 0.78);
      --krg-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
    }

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
      border-radius: 9999px;
      background: color-mix(in srgb, var(--krg-bg) 92%, transparent);
      color: var(--krg-fg);
      border: 1px solid var(--krg-border);
      box-shadow: var(--krg-shadow);
      font: 500 12px/1.3 ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      backdrop-filter: blur(10px);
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
      color: var(--krg-muted-fg);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-inline-size: 220px;
    }
    .krg-bar__btn {
      appearance: none;
      border: 1px solid var(--krg-border);
      background: var(--krg-bg);
      color: var(--krg-fg);
      padding: 4px 10px;
      border-radius: 9999px;
      font: 500 12px/1.25 inherit;
      cursor: pointer;
      text-decoration: none;
      white-space: nowrap;
      transition: background-color 140ms ease, opacity 140ms ease;
    }
    .krg-bar__btn:hover { background: var(--krg-muted); }
    .krg-bar__btn--primary {
      background: var(--krg-primary);
      color: var(--krg-primary-fg);
      border-color: var(--krg-primary);
    }
    .krg-bar__btn--primary:hover { opacity: 0.9; background: var(--krg-primary); }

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
      color: #f59e0b;
      vertical-align: middle;
      pointer-events: none;
    }

    /* Centered shadcn native <dialog> */
    dialog.krg-dialog {
      margin: auto;
      padding: 0;
      inline-size: min(420px, calc(100vw - 32px));
      border-radius: calc(var(--krg-radius) + 4px);
      border: 1px solid var(--krg-border);
      background: var(--krg-bg);
      color: var(--krg-fg);
      box-shadow: var(--krg-shadow);
      font: 400 14px/1.5 ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    dialog.krg-dialog:modal {
      overscroll-behavior: contain;
    }
    dialog.krg-dialog::backdrop {
      background: var(--krg-backdrop);
      backdrop-filter: blur(4px);
      overflow: hidden;
      overscroll-behavior: contain;
    }
    dialog.krg-dialog[open] {
      display: block;
      animation: krg-pop 150ms ease-out;
    }
    @keyframes krg-pop {
      from { opacity: 0; transform: scale(0.96); }
      to { opacity: 1; transform: scale(1); }
    }
    .krg-dialog__body {
      padding: 24px 24px 20px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 8px;
    }
    .krg-dialog__icon {
      inline-size: 44px;
      block-size: 44px;
      border-radius: 10px;
      display: grid;
      place-items: center;
      background: var(--krg-muted);
      border: 1px solid var(--krg-border);
      color: var(--krg-fg);
    }
    .krg-dialog__title {
      margin: 4px 0 0;
      font-size: 16px;
      font-weight: 600;
      letter-spacing: -0.01em;
      color: var(--krg-fg);
    }
    .krg-dialog__msg {
      margin: 0;
      color: var(--krg-muted-fg);
      font-size: 13.5px;
    }
    .krg-dialog__pill {
      display: inline-block;
      margin-block-start: 4px;
      padding: 3px 10px;
      border-radius: 9999px;
      background: var(--krg-muted);
      border: 1px solid var(--krg-border);
      color: var(--krg-fg);
      font: 500 12px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace;
      word-break: break-word;
    }
    .krg-dialog__role {
      font-size: 12px;
      color: var(--krg-muted-fg);
    }
    .krg-dialog__footer {
      display: flex;
      justify-content: center;
      gap: 8px;
      padding: 14px 24px;
      border-top: 1px solid var(--krg-border);
      background: color-mix(in srgb, var(--krg-muted) 45%, transparent);
    }
    .krg-dialog__btn {
      appearance: none;
      border: 1px solid var(--krg-border);
      background: var(--krg-bg);
      color: var(--krg-fg);
      padding: 7px 16px;
      border-radius: var(--krg-radius);
      font: 500 13px/1.25 inherit;
      cursor: pointer;
      text-decoration: none;
      transition: background-color 140ms ease, opacity 140ms ease;
    }
    .krg-dialog__btn:hover { background: var(--krg-muted); }
    .krg-dialog__btn--primary {
      background: var(--krg-primary);
      color: var(--krg-primary-fg);
      border-color: var(--krg-primary);
    }
    .krg-dialog__btn--primary:hover { opacity: 0.9; background: var(--krg-primary); }

    /* Centered Seamless Page-Level Route Guard Overlay */
    .krg-route-guard {
      position: fixed;
      inset: 0;
      z-index: 99980;
      display: grid;
      place-items: center;
      padding: 20px;
      background: var(--krg-guard-bg);
      backdrop-filter: blur(8px);
      font: 400 14px/1.5 ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .krg-route-guard__card {
      inline-size: min(440px, 100%);
      background: var(--krg-bg);
      color: var(--krg-fg);
      border: 1px solid var(--krg-border);
      border-radius: calc(var(--krg-radius) + 4px);
      overflow: hidden;
      box-shadow: var(--krg-shadow);
    }

    body.krg-suppress-native-alert .el-notification--error,
    body.krg-suppress-native-alert .el-message--error {
      display: none !important;
    }

    @media (prefers-reduced-motion: reduce) {
      dialog.krg-dialog[open] { animation: none; }
    }
  `;
  document.head.appendChild(style);
  syncThemeAttr();

  mql.addEventListener('change', syncThemeAttr);
  window.addEventListener('storage', (e) => {
    if (e.key === 'color-scheme' || e.key === 'theme') syncThemeAttr();
  });
  new MutationObserver(syncThemeAttr).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class']
  });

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
    if (p.startsWith('/flows')) return { section: 'flows', namespace: null };
    if ((m = p.match(/^\/executions\/([^/]+)\/([^/]+)/))) {
      return { section: 'executions', namespace: decodeURIComponent(m[1]), flowId: decodeURIComponent(m[2]) };
    }
    if (p.startsWith('/executions')) return { section: 'executions', namespace: null };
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

  // --- Reusable Centered Native <dialog> Blocker (Deduplicated) ---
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
    syncThemeAttr();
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

    syncThemeAttr();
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
        '<div class="krg-dialog__body">' +
          '<div class="krg-dialog__icon">' + SHIELD_SVG + '</div>' +
          '<h1 class="krg-dialog__title">' + escapeHtml(denied.label) + ' is Restricted</h1>' +
          '<p class="krg-dialog__msg">Your role does not have permission to view this section.</p>' +
          '<span class="krg-dialog__pill">Requires ' + escapeHtml(denied.perm + scopeSuffix) + '</span>' +
          '<div class="krg-dialog__role">Current access: ' + escapeHtml(formatRoleSummary()) + '</div>' +
        '</div>' +
        '<div class="krg-dialog__footer">' +
          '<button type="button" id="krg-rg-back" class="krg-dialog__btn">Go Back</button>' +
          '<a href="/ui/main/flows" class="krg-dialog__btn krg-dialog__btn--primary">Go to Flows</a>' +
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
      syncThemeAttr();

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
