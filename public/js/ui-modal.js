/**
 * UI Modal System
 * Reusable, accessible, promise-based modal dialogs for the entire application.
 */
(function initUIModals() {
  if (document.getElementById('global-ui-modal')) return;

  const modalStyles = `
    dialog#global-ui-modal {
      padding: 0; border: 1px solid rgba(255,255,255,0.1); border-radius: 12px;
      background: #0f172a; color: #f8fafc; box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
      max-width: 90vw; width: 420px; font-family: 'Inter', 'DM Sans', sans-serif;
    }
    dialog#global-ui-modal::backdrop { background: rgba(0, 0, 0, 0.6); backdrop-filter: blur(4px); }
    .ui-modal-content { padding: 24px; }
    .ui-modal-title { margin: 0 0 12px 0; font-size: 1.25rem; font-weight: 600; display: flex; align-items: center; gap: 8px; }
    .ui-modal-title.error { color: #f43f5e; }
    .ui-modal-title.warning { color: #eab308; }
    .ui-modal-title.success { color: #10b981; }
    .ui-modal-title.info { color: #38bdf8; }
    .ui-modal-body { margin: 0 0 24px 0; font-size: 0.95rem; color: #cbd5e1; line-height: 1.5; }
    .ui-modal-actions { display: flex; justify-content: flex-end; gap: 12px; }
    .ui-modal-btn { padding: 10px 18px; border: none; border-radius: 8px; font-weight: 600; font-size: 0.9rem; cursor: pointer; transition: all 0.2s; }
    .ui-modal-btn.cancel { background: rgba(255,255,255,0.1); color: #fff; }
    .ui-modal-btn.cancel:hover { background: rgba(255,255,255,0.15); }
    .ui-modal-btn.confirm { background: #10b981; color: #fff; }
    .ui-modal-btn.confirm:hover { background: #059669; }
    .ui-modal-btn.confirm.error { background: #f43f5e; }
    .ui-modal-btn.confirm.error:hover { background: #e11d48; }
    .ui-modal-btn.confirm.info { background: #3b82f6; }
    .ui-modal-btn.confirm.info:hover { background: #2563eb; }
  `;

  const styleEl = document.createElement('style');
  styleEl.innerHTML = modalStyles;
  document.head.appendChild(styleEl);

  const dialogEl = document.createElement('dialog');
  dialogEl.id = 'global-ui-modal';
  dialogEl.setAttribute('aria-labelledby', 'ui-modal-title');
  dialogEl.setAttribute('aria-describedby', 'ui-modal-body');
  document.body.appendChild(dialogEl);

  let originalBodyOverflow = '';
  let originalHtmlOverflow = '';
  let isScrollLocked = false;

  function lockScroll() {
    if (!isScrollLocked) {
      originalBodyOverflow = document.body.style.overflow;
      originalHtmlOverflow = document.documentElement.style.overflow;
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
      isScrollLocked = true;
    }
  }

  function restoreScroll() {
    if (isScrollLocked) {
      document.body.style.overflow = originalBodyOverflow;
      document.documentElement.style.overflow = originalHtmlOverflow;
      isScrollLocked = false;
    }
  }

  function openModal({ title, message, type = 'info', confirmText = 'OK', cancelText = 'Cancel', isConfirm = false }) {
    // Prevent hanging promises if modals are stacked rapidly
    if (dialogEl.open) {
      dialogEl.close();
    }

    return new Promise((resolve) => {
      let isResolved = false;
      let icon = '';
      if (type === 'error') icon = '⚠️';
      else if (type === 'success') icon = '✅';
      else if (type === 'warning') icon = '⚡';
      else icon = 'ℹ️';

      dialogEl.innerHTML = `
        <div class="ui-modal-content">
          <h3 class="ui-modal-title ${type}" id="ui-modal-title">${icon} ${title}</h3>
          <p class="ui-modal-body" id="ui-modal-body">${message}</p>
          <div class="ui-modal-actions">
            ${isConfirm ? `<button class="ui-modal-btn cancel" id="ui-modal-cancel">${cancelText}</button>` : ''}
            <button class="ui-modal-btn confirm ${type}" id="ui-modal-confirm">${confirmText}</button>
          </div>
        </div>
      `;

      const btnConfirm = dialogEl.querySelector('#ui-modal-confirm');
      const btnCancel = dialogEl.querySelector('#ui-modal-cancel');
      const cleanup = (val) => { 
        if (isResolved) return;
        isResolved = true;
        dialogEl.close(); 
        resolve(val); 
      };

      btnConfirm.addEventListener('click', () => cleanup(true));
      if (btnCancel) btnCancel.addEventListener('click', () => cleanup(false));
      
      dialogEl.onclose = () => {
        restoreScroll();
        if (!isResolved) {
          isResolved = true;
          resolve(false);
        }
      };
      dialogEl.onclick = (e) => { if (e.target === dialogEl) cleanup(false); };

      lockScroll();
      dialogEl.showModal();
      btnConfirm.focus();
    });
  }

  window.showAlertModal = (options) => openModal({ ...options, isConfirm: false });
  window.showConfirmModal = (options) => openModal({ ...options, isConfirm: true });
  window.showSuccessModal = (options) => openModal({ ...options, type: 'success', isConfirm: false });

  // Global Read-Only Mode UX Enforcement
  document.addEventListener('DOMContentLoaded', () => {
    const match = document.cookie.match(/(?:^|; )jk_lifecycle=([^;]*)/);
    if (match && match[1] === 'READ_ONLY') {
      let countdownHtml = '';
      const daysMatch = document.cookie.match(/(?:^|; )jk_days_until_lock=([^;]*)/);
      if (daysMatch && daysMatch[1]) {
        const days = parseInt(daysMatch[1], 10);
        if (days === 0) {
          countdownHtml = '<br><span style="color: #f43f5e; font-weight: 600; display: inline-block; margin-top: 4px;">⏳ Account locking today</span>';
        } else {
          countdownHtml = `<br><span style="color: var(--blue-400); font-weight: 600; display: inline-block; margin-top: 4px;">⏳ ${days} days remaining before account lock</span>`;
        }
      }

      // Inject flow-aware warning banner below navbar
      const banner = document.createElement('div');
      banner.className = 'dashboard-container';
      banner.style.cssText = 'margin-top: 14px; margin-bottom: 0;';
      banner.innerHTML = `
        <div style="background: rgba(245, 158, 11, 0.1); border-left: 4px solid var(--amber-500, #f59e0b); border-radius: 8px; padding: 12px 16px; display: flex; align-items: center; gap: 12px; font-family: 'DM Sans', sans-serif; border-top: 1px solid rgba(245, 158, 11, 0.05); border-right: 1px solid rgba(245, 158, 11, 0.05); border-bottom: 1px solid rgba(245, 158, 11, 0.05); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); -webkit-font-smoothing: antialiased;">
          <div style="font-size: 1.25rem; line-height: 1;">⚠️</div>
          <div style="display: flex; flex-direction: column; gap: 2px;">
            <strong style="color: var(--amber-400, #fbbf24); font-size: 0.9rem; letter-spacing: 0.5px;">READ ONLY MODE</strong>
            <span style="color: var(--slate-300, #cbd5e1); font-size: 0.85rem; line-height: 1.4;">You can continue viewing data but changes cannot be saved until subscription renewal.${countdownHtml}</span>
          </div>
        </div>
      `;
      
      const nav = document.querySelector('nav');
      if (nav) {
        nav.insertAdjacentElement('afterend', banner);
      } else {
        const mainPage = document.querySelector('main.page');
        if (mainPage) mainPage.prepend(banner);
        else document.body.prepend(banner);
      }
    }
  });
})();