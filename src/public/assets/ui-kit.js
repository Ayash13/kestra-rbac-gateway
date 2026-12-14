(() => {
  const STORAGE_KEY = 'color-scheme';
  const mql = window.matchMedia('(prefers-color-scheme: dark)');

  function getStoredTheme() {
    try {
      const val = localStorage.getItem(STORAGE_KEY);
      return val === 'light' || val === 'dark' ? val : null;
    } catch {
      return null;
    }
  }

  function getEffectiveTheme() {
    return getStoredTheme() ?? (mql.matches ? 'dark' : 'light');
  }

  function applyThemeMeta(stored) {
    let meta = document.querySelector('meta[name="color-scheme"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'color-scheme';
      document.head.appendChild(meta);
    }
    meta.content = stored ?? 'light dark';
  }

  function toggleTheme() {
    const current = getEffectiveTheme();
    const target = current === 'dark' ? 'light' : 'dark';
    const systemPref = mql.matches ? 'dark' : 'light';
    let nextStored = null;

    try {
      if (target === systemPref) {
        localStorage.removeItem(STORAGE_KEY);
        nextStored = null;
      } else {
        localStorage.setItem(STORAGE_KEY, target);
        nextStored = target;
      }
    } catch {
      nextStored = target;
    }

    applyThemeMeta(nextStored);
    return target;
  }

  function initThemeToggle(buttonEl) {
    if (!buttonEl) return;
    applyThemeMeta(getStoredTheme());

    buttonEl.addEventListener('click', () => {
      const resolved = toggleTheme();
      buttonEl.setAttribute('aria-label', resolved === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    });

    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_KEY) {
        applyThemeMeta(getStoredTheme());
      }
    });
  }

  // --- Escape helper ---
  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  // --- Reusable Native <dialog> Helper ---
  function wireLightDismiss(dialog) {
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const outside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
      dialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) dialog.close(); });
    }
  }

  let confirmDialog = null;
  function confirmModal({ title, description, confirmLabel = 'Confirm', cancelLabel = 'Cancel', destructive = false }) {
    return new Promise((resolve) => {
      if (!confirmDialog) {
        confirmDialog = document.createElement('dialog');
        confirmDialog.className = 'ui-dialog';
        confirmDialog.setAttribute('closedby', 'any');
        confirmDialog.setAttribute('aria-labelledby', 'ui-confirm-title');
        confirmDialog.innerHTML =
          '<div class="p-6 space-y-2">' +
            '<h1 id="ui-confirm-title" class="text-base font-semibold tracking-tight"></h1>' +
            '<p id="ui-confirm-desc" class="text-sm text-[var(--muted-foreground)]"></p>' +
          '</div>' +
          '<form method="dialog" class="flex justify-end gap-2 px-6 py-4 border-t border-[var(--border)] bg-[var(--muted)]/40">' +
            '<button id="ui-confirm-cancel" value="cancel" class="ui-btn ui-btn-outline" autofocus></button>' +
            '<button id="ui-confirm-ok" value="confirm" class="ui-btn"></button>' +
          '</form>';
        wireLightDismiss(confirmDialog);
        document.body.appendChild(confirmDialog);
      }

      confirmDialog.querySelector('#ui-confirm-title').textContent = title;
      confirmDialog.querySelector('#ui-confirm-desc').textContent = description || '';
      confirmDialog.querySelector('#ui-confirm-cancel').textContent = cancelLabel;

      const okBtn = confirmDialog.querySelector('#ui-confirm-ok');
      okBtn.textContent = confirmLabel;
      okBtn.className = 'ui-btn ' + (destructive ? 'ui-btn-destructive' : 'ui-btn-primary');

      const onClose = () => {
        const accepted = confirmDialog.returnValue === 'confirm';
        confirmDialog.returnValue = '';
        resolve(accepted);
      };
      confirmDialog.addEventListener('close', onClose, { once: true });
      confirmDialog.showModal();
    });
  }

  // --- Reusable Toast Notifications (popover="manual") ---
  let toastRegion = null;
  let liveRegion = null;

  function ensureToastMounts() {
    if (!toastRegion) {
      toastRegion = document.createElement('div');
      toastRegion.className = 'ui-toast-region';
      toastRegion.setAttribute('role', 'region');
      toastRegion.setAttribute('aria-label', 'Notifications');
      document.body.appendChild(toastRegion);
    }
    if (!liveRegion) {
      liveRegion = document.createElement('div');
      liveRegion.className = 'sr-only';
      liveRegion.setAttribute('aria-live', 'assertive');
      document.body.appendChild(liveRegion);
    }
  }

  function notify(message, { variant = 'default' } = {}) {
    ensureToastMounts();
    const toast = document.createElement('div');
    const id = 'ui-toast-' + Math.random().toString(36).slice(2, 9);
    toast.id = id;
    toast.className = 'ui-toast' + (variant === 'destructive' ? ' ui-toast-destructive' : '');

    const hasPopover = Object.hasOwn(HTMLElement.prototype, 'popover');
    if (hasPopover) toast.setAttribute('popover', 'manual');

    const text = document.createElement('span');
    text.textContent = message;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ui-btn ui-btn-ghost ui-btn-sm';
    btn.textContent = 'Close';
    if (hasPopover) {
      btn.setAttribute('popovertarget', id);
      btn.setAttribute('popovertargetaction', 'hide');
    }

    const dismissNow = () => {
      if (hasPopover) { try { toast.hidePopover(); } catch {} }
      toast.remove();
    };
    btn.addEventListener('click', dismissNow);
    toast.append(text, btn);
    toastRegion.appendChild(toast);

    if (hasPopover) { try { toast.showPopover(); } catch {} }

    if (typeof document.ariaNotify === 'function') {
      document.ariaNotify(message);
    } else {
      liveRegion.textContent = '';
      requestAnimationFrame(() => { liveRegion.textContent = message; });
    }

    setTimeout(function autoClose() {
      if (toast.contains(document.activeElement)) return setTimeout(autoClose, 2500);
      dismissNow();
    }, 4500);
  }

  window.UI = {
    theme: { initThemeToggle, toggleTheme, getEffectiveTheme, getStoredTheme },
    dialog: { confirm: confirmModal, wireLightDismiss },
    toast: { notify },
    esc
  };
})();
