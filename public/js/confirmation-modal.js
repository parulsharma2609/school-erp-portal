/* Global Confirmation Modal Logic */
window._expectedCaptchaAnswer = 0;
window._isActionConfirmed = false;
window._targetFormId = '';
window._pendingCallback = null;

window.handleConfirmationSubmit = function(event, formId, title, text, buttonText, theme = 'danger') {
  if (!window._isActionConfirmed) {
    event.preventDefault();
    window._targetFormId = formId;
    window.openConfirmationModal(title, text, buttonText, theme);
  }
  return window._isActionConfirmed;
};

window.openConfirmationModal = function(titleOrOptions, text, buttonText, themeParam = 'danger') {
  let title = titleOrOptions;
  let theme = themeParam;

  // Support new Object syntax while preserving old positional syntax
  if (typeof titleOrOptions === 'object' && titleOrOptions !== null) {
    title = titleOrOptions.title;
    text = titleOrOptions.message || titleOrOptions.text;
    buttonText = titleOrOptions.buttonText;
    theme = titleOrOptions.theme || 'danger';
    window._pendingCallback = titleOrOptions.callback || null;
  } else {
    window._pendingCallback = null;
  }

  document.getElementById('confirmationModalTitle').textContent = title || 'Confirm Action';
  document.getElementById('confirmationModalText').innerHTML = text || 'This is a critical action. Please solve the math problem below to confirm.';
  document.getElementById('confirmationModalConfirmBtn').textContent = buttonText || 'Confirm';

  const num1 = Math.floor(Math.random() * 10) + 1;
  const num2 = Math.floor(Math.random() * 10) + 1;
  window._expectedCaptchaAnswer = num1 + num2;
  
  document.getElementById('captchaQuestion').textContent = `${num1} + ${num2} =`;
  document.getElementById('captchaInput').value = '';
  
  const errorMsg = document.getElementById('captchaError');
  if (errorMsg) errorMsg.style.display = 'none';
  
  const modal = document.getElementById('confirmationModal');
  
  // Apply requested theme
  modal.classList.remove('confirmation-modal-danger', 'confirmation-modal-success', 'confirmation-modal-info', 'confirmation-modal-warning');
  modal.classList.add(`confirmation-modal-${theme}`);

  modal.style.display = 'flex';
  setTimeout(() => { modal.classList.add('active'); document.getElementById('captchaInput').focus(); }, 10);
};

window.closeConfirmationModal = function() {
  window._pendingCallback = null;
  const modal = document.getElementById('confirmationModal');
  modal.classList.remove('active');
  setTimeout(() => {
    modal.style.display = 'none';
    modal.classList.remove('confirmation-modal-success', 'confirmation-modal-info', 'confirmation-modal-warning');
    modal.classList.add('confirmation-modal-danger');
  }, 300);
};

window.confirmAction = function() {
  const userAnswer = parseInt(document.getElementById('captchaInput').value, 10);
  if (userAnswer === window._expectedCaptchaAnswer) {
    window._isActionConfirmed = true;
    if (window._pendingCallback) {
      const cb = window._pendingCallback;
      window._pendingCallback = null;
      window.closeConfirmationModal();
      cb();
    } else {
      const form = document.getElementById(window._targetFormId);
      if (form) { const submitBtn = form.querySelector('button[type="submit"]'); if (submitBtn) { submitBtn.innerHTML = 'Processing...'; submitBtn.disabled = true; } window.closeConfirmationModal(); form.submit(); }
    }
  } else {
    const errorMsg = document.getElementById('captchaError');
    if (errorMsg) errorMsg.style.display = 'block';
    const input = document.getElementById('captchaInput');
    if (input) { input.value = ''; input.focus(); }
  }
};