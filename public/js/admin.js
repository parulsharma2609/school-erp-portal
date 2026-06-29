(function () {

  function applyLockedImageState(card) {
    card.dataset.questionLocked = 'true';
    card.querySelectorAll('.image-upload-wrapper').forEach(wrapper => {
      const fileUploadLabel = wrapper.querySelector('.file-upload-btn');
      const removeBtn = wrapper.querySelector('.remove-btn, .remove-img-btn, .remove-image-btn');

      if (fileUploadLabel) fileUploadLabel.style.display = 'none';
      if (removeBtn) removeBtn.remove();
    });

    card.querySelectorAll('input[type="file"]').forEach(el => {
      el.disabled = true;
      el.tabIndex = -1;
    });
  }

  function lockQuestionCard(card) {
    card.dataset.questionLocked = 'true';
    if (!card.querySelector('.qb-lock-msg')) {
      const msg = document.createElement('div');
      msg.className = 'qb-lock-msg';
      msg.style.cssText = 'color: #eab308; font-size: 0.85rem; font-weight: 500; margin-bottom: 10px; padding: 8px; background: rgba(234, 179, 8, 0.1); border-left: 3px solid #eab308; border-radius: 4px;';
      msg.innerHTML = '🔒 Used in previous attempts. Changes won’t be saved.';
      const header = card.querySelector('.card-header, legend, .card-title, h4, h5') || card.firstChild;
      if (header && header.parentNode) {
        header.parentNode.insertBefore(msg, header.nextSibling);
      }
    }

    card.querySelectorAll('input:not([type="hidden"]):not([type="button"]):not([type="submit"]), textarea, select').forEach(input => {
      if (input.closest('.qb-add-btn') || input.closest('button')) return;

      if (input.tagName === 'SELECT' || input.type === 'radio' || input.type === 'checkbox' || input.type === 'file') {
        input.style.pointerEvents = 'none';
        input.tabIndex = -1;
      } else {
        input.readOnly = true;
      }
      input.style.backgroundColor = 'rgba(30, 41, 59, 0.4)';
      input.style.cursor = 'not-allowed';
      input.style.opacity = '0.7';

      if (input.tagName === 'SELECT' && input.classList.contains('aos-initialized')) {
        const wrapper = input.closest('.aos-select-wrapper');
        if (wrapper) {
          wrapper.style.pointerEvents = 'none';
          wrapper.style.opacity = '0.7';
          const display = wrapper.querySelector('.aos-select-display');
          if (display) {
            display.style.backgroundColor = 'rgba(30, 41, 59, 0.4)';
            display.style.cursor = 'not-allowed';
          }
        }
      }
    });

    applyLockedImageState(card);
  }

  // Cleanup the malformed Google Fonts URL throwing the MIME type error
  document.querySelectorAll('link[rel="stylesheet"]').forEach(link => {
    let decoded = decodeURIComponent(link.href);
    if (decoded.includes('<') || decoded.includes('>')) {
      const match = decoded.match(/(https:\/\/fonts\.googleapis\.com[^<>]*)/);
      if (match) {
        link.href = match[1];
      } else {
        link.href = decoded.replace(/[<>]/g, '');
      }
    }
  });

  const initAdminJS = () => {
    // 1. RESTORE NATIVE ADD QUESTION LOGIC (Crucial for form to work)
    const questionList = document.querySelector('[data-question-list], #question-list, .question-list, #questions-container');
    let addQuestionButton = document.querySelector('[data-add-question]');
    if (!addQuestionButton) {
      addQuestionButton = Array.from(document.querySelectorAll('button, a')).find(el => {
        if (el.classList.contains('qb-add-btn') || el.closest('#qb-modal')) return false;
        if (el.getAttribute('onclick') && el.getAttribute('onclick').toLowerCase().includes('addquestion')) return true;
        const text = (el.textContent || '').toLowerCase();
        return text.includes('add') && (text.includes('question') || text.includes('new')) && text.length < 30;
      });
    }

    // Store globally so the Question Bank never has to guess again
    window._qbNativeAddBtn = addQuestionButton;
    window._qbNativeList = questionList;

    if (questionList && addQuestionButton && !addQuestionButton.dataset.nativeInitialized) {
      addQuestionButton.dataset.nativeInitialized = 'true';
      addQuestionButton.addEventListener('click', () => {
        const index = questionList.children.length;
        const templateEl = document.querySelector('[data-question-template], #question-template, .question-template');
        if (templateEl) {
          const template = templateEl.innerHTML.replaceAll('__INDEX__', index);
          questionList.insertAdjacentHTML('beforeend', template);
        }
      });
    }

    // Inject hidden targets into the HTML template so draft/autosave systems can serialize them
    const templateEl = document.querySelector('[data-question-template], #question-template, .question-template');
    if (templateEl) {
      let tmplHtml = templateEl.innerHTML;
      if (!tmplHtml.includes('[__INDEX__][id]"')) tmplHtml += '<input type="hidden" name="questions[__INDEX__][id]" value="">';
      if (!tmplHtml.includes('[__INDEX__][question_id]"')) tmplHtml += '<input type="hidden" name="questions[__INDEX__][question_id]" value="">';
      templateEl.innerHTML = tmplHtml;
    }

    // Ensure all existing cards have these inputs mapped so they survive page refresh & draft restore
    window.injectHiddenIdFields = () => {
      document.querySelectorAll('.question-card, fieldset, .card.mb-4, [data-question-list] > *, #question-list > *').forEach(card => {
        const baseInput = card.querySelector('[name*="[question]"]');
        if (baseInput) {
          const nameMatch = baseInput.name.match(/(questions\[\d+\])/);
          if (nameMatch) {
            const prefix = nameMatch[1];
            let idInput = card.querySelector(`input[name="${prefix}[id]"]`);
            if (!idInput) {
              card.insertAdjacentHTML('beforeend', `<input type="hidden" name="${prefix}[id]" value="">`);
              idInput = card.querySelector(`input[name="${prefix}[id]"]`);
            }
            let qIdInput = card.querySelector(`input[name="${prefix}[question_id]"]`);
            if (!qIdInput) {
              card.insertAdjacentHTML('beforeend', `<input type="hidden" name="${prefix}[question_id]" value="${idInput.value || ''}">`);
            } else if (!qIdInput.value && idInput.value) {
              qIdInput.value = idInput.value;
            }
          }
        }
      });
    };
    window.injectHiddenIdFields();

    // Image Preview Restoration for Edits/Drafts
    window.restoreImagePreviews = () => {
      document.querySelectorAll('.image-upload-wrapper').forEach(wrapper => {
        const hiddenInput = wrapper.querySelector('input[type="hidden"]');
        const fileUploadLabel = wrapper.querySelector('.file-upload-btn');
        const fileBtnSpan = fileUploadLabel ? fileUploadLabel.querySelector('span') : null;
        let previewImg = wrapper.querySelector('img.img-preview, img.zoomable-img');
        let removeBtn = wrapper.querySelector('.remove-btn, .remove-img-btn, .remove-image-btn');

        const card = wrapper.closest('.question-card, fieldset, .card.mb-4, [data-question-list] > *, #question-list > *');
        const isLockedQBQuestion = card && card.dataset.questionLocked === 'true';

        if (hiddenInput && hiddenInput.value && hiddenInput.value.trim() !== '') {
          // Decode URL if escaped
          let url = hiddenInput.value;
          if (url.includes('&#') || url.includes('&amp;')) {
            const txt = document.createElement('textarea');
            txt.innerHTML = url;
            url = txt.value;
            hiddenInput.value = url;
          }

          if (!previewImg || previewImg.src !== url) {
            // Restore Image
            if (!previewImg) {
              previewImg = document.createElement('img');
              previewImg.className = 'img-preview zoomable-img';
              previewImg.src = url;
              previewImg.style.marginTop = '10px';
              previewImg.style.maxWidth = '100%';
              previewImg.style.maxHeight = '200px';
              previewImg.style.borderRadius = '8px';
              previewImg.style.display = 'block';
              previewImg.style.cursor = 'zoom-in';
              previewImg.onclick = function(e) { 
                e.stopPropagation();
                if (typeof window.openImagePreview === 'function') window.openImagePreview(this.src); 
              };
              hiddenInput.parentNode.insertBefore(previewImg, hiddenInput.nextSibling);
            } else {
              previewImg.src = url;
              previewImg.style.display = 'block';
            }
          }

          if (isLockedQBQuestion) {
            if (removeBtn) removeBtn.remove();
            if (fileUploadLabel) fileUploadLabel.style.display = 'none';
          } else {
            // Restore Remove Button
            if (!removeBtn) {
              removeBtn = document.createElement('button');
              removeBtn.type = 'button';
              removeBtn.className = 'btn-secondary remove-btn remove-image-btn';
              removeBtn.style.marginTop = '8px';
              removeBtn.style.padding = '6px 12px';
              removeBtn.style.fontSize = '0.85rem';
              removeBtn.innerHTML = '🗑️ Remove';
              removeBtn.onclick = function() {
                if (typeof window.removeImage === 'function') {
                  window.removeImage(this);
                } else {
                  hiddenInput.value = '';
                  previewImg.remove();
                  this.remove();
                  if (fileBtnSpan) {
                    fileBtnSpan.textContent = hiddenInput.name.includes('option') ? '🖼️ Add Option Image' : '🖼️ Add Question Image';
                  }
                }
              };
              wrapper.appendChild(removeBtn);
            } else {
              removeBtn.style.display = 'inline-block';
            }

            // Update Upload Button Text
            if (fileBtnSpan) {
              const isOption = hiddenInput.name.includes('option');
              fileBtnSpan.textContent = isOption ? '🔄 Change Option Image' : '🔄 Change Question Image';
            }
            
            if (fileUploadLabel) fileUploadLabel.style.display = 'inline-block';
          }
        } else if (hiddenInput) {
          // Clean up DOM if hidden input is empty (e.g. during draft restore)
          if (previewImg) previewImg.remove();
          if (removeBtn) removeBtn.remove();
          
          if (isLockedQBQuestion) {
            if (fileUploadLabel) fileUploadLabel.style.display = 'none';
            wrapper.style.display = 'none';
          } else {
            if (fileBtnSpan) {
              const isOption = hiddenInput.name.includes('option');
              fileBtnSpan.textContent = isOption ? '🖼️ Add Option Image' : '🖼️ Add Question Image';
            }
            if (fileUploadLabel) fileUploadLabel.style.display = 'inline-block';
            wrapper.style.display = 'block';
          }
        }
      });
    };
    window.restoreImagePreviews();

    // Event-driven synchronization for Draft Restores and Dynamic Hydration
    const qList = document.querySelector('[data-question-list], #question-list, .question-list, #questions-container');
    if (qList) {
      const observer = new MutationObserver((mutations) => {
        const hasNewNodes = mutations.some(
          m => m.type === 'childList' && m.addedNodes.length > 0
        );

        if (hasNewNodes && typeof window.restoreImagePreviews === 'function') {
          window.restoreImagePreviews();
        }
      });

      observer.observe(qList, {
        childList: true,
        subtree: true
      });
    }

    // Maintain existing delete confirmation logic
    document.querySelectorAll('[data-confirm-delete]').forEach((form) => {
      if (form.dataset.deleteInitialized) return;
      form.dataset.deleteInitialized = 'true';
      form.addEventListener('submit', (event) => {
        const name = form.dataset.confirmDelete || 'this item';
      
      // Ensure the form has an ID for the global modal to target upon success
      if (!form.id) {
        form.id = 'delete-form-' + Math.random().toString(36).substr(2, 9);
        }
      
      const title = 'Confirm Deletion';
      const text = `Delete ${name}? This removes results, class history, sessions, and user record permanently. Please solve the math problem to confirm.`;
      
      window.handleConfirmationSubmit(event, form.id, title, text, 'Delete');
      });
    });

    // Form validation for multi-select classes
    document.querySelectorAll('form').forEach(form => {
      if (form.dataset.classValidationInitialized) return;
      form.dataset.classValidationInitialized = 'true';
      form.addEventListener('submit', (event) => {
        const classCheckboxes = form.querySelectorAll('input[name="class_ids[]"]');
        if (classCheckboxes.length > 0) {
          const isChecked = Array.from(classCheckboxes).some(cb => cb.checked);
          if (!isChecked) {
            event.preventDefault();
            if (window.showAlertModal) window.showAlertModal({ title: 'Validation Error', message: 'Please select at least one class.', type: 'warning' });
            else alert('Please select at least one class.');
          }
        }
      });
    });

    // Give DOM a small delay to finish rendering before initializing
    setTimeout(initQuestionBank, 200);

    // Initialize cache for immediate visual locking during draft restore
    window._qbLockedCache = window._qbLockedCache || new Set();

    // Expose a reusable function to apply locks to natively rendered questions, draft restores, and autosaves
    window.applyQuestionLocks = function() {
      if (window.location.pathname.match(/\/(admin|teacher)\/tests\/(\d+\/edit|new)/)) {
        const qIds = [];
        document.querySelectorAll('input[name$="[question_id]"]').forEach(el => {
          if (el.name && el.name.match(/questions\[\d+\]/)) {
            const id = parseInt(el.value, 10);
            if (!isNaN(id) && id > 0) qIds.push(id);
          }
        });
        
        if (qIds.length > 0) {
          const applyVisualLocks = () => {
            document.querySelectorAll('input[name$="[question_id]"]').forEach(el => {
              const id = parseInt(el.value, 10);
              if (window._qbLockedCache.has(id)) {
                const card = el.closest('.question-card, fieldset, .card.mb-4, [data-question-list] > *, #question-list > *');
                if (card) lockQuestionCard(card);
              }
            });
          };

          // 1. Apply from cache instantly
          applyVisualLocks();

          // 2. Fetch from backend to ensure cache is correct
          const basePath = window.location.pathname.startsWith('/teacher') ? '/teacher' : '/admin';
          fetch(`${basePath}/api/questions/lock-status`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ questionIds: qIds })
          })
          .then(res => res.json())
          .then(data => {
            if (data.lockedIds && data.lockedIds.length > 0) {
              data.lockedIds.forEach(id => window._qbLockedCache.add(id));
              applyVisualLocks();
            }
          }).catch(err => console.error('Failed to fetch lock status', err));
        }
      }
    };

    // Run initial check on page load
    setTimeout(window.restoreQuestionBankUI, 400);
  };

  window.restoreQuestionBankUI = () => {
    if (typeof window.injectHiddenIdFields === 'function') window.injectHiddenIdFields();
    if (typeof window.syncAddedQuestionIds === 'function') window.syncAddedQuestionIds();
    if (typeof window.restoreImagePreviews === 'function') window.restoreImagePreviews();
    if (typeof window.applyQuestionLocks === 'function') window.applyQuestionLocks();
  };

  const applyBadgeStyles = () => {
    document.querySelectorAll('.status-badge, .pill, .badge, .action-link').forEach(el => {
      const text = el.textContent.trim();
      if (text === 'Published' && !el.dataset.styled) {
        el.classList.add('published');
        el.dataset.styled = 'true';
      } else if (text === 'Unpublished' && !el.dataset.styled) {
        el.classList.add('unpublished');
        el.dataset.styled = 'true';
      }
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { initAdminJS(); applyBadgeStyles(); });
  } else {
    initAdminJS();
    applyBadgeStyles();
  }

  function initQuestionBank() {
    if (document.querySelector('.qb-add-btn')) return; // Ensure we don't inject twice

    // Identify the "Questions Setup" heading to place the button next to it
    const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6, .card-header, .card-title'));
    const setupHeading = headings.find(el => el.textContent.toLowerCase().includes('questions setup'));

    if (!setupHeading) {
      return;
    }

    // Prevent Question Bank injection if the page is in Read-Only / Locked Mode
    if (!document.getElementById('submitBtn')) {
      return;
    }

    const qbBtn = document.createElement('button');
    qbBtn.type = 'button';
    qbBtn.className = 'btn btn-secondary qb-add-btn';
    qbBtn.innerHTML = '+ Add From Question Bank';
    
    qbBtn.style.cssText = `
      margin-left: 15px; padding: 6px 12px; background-color: #475569; 
      color: #ffffff; border: none; border-radius: 4px; font-weight: 600; font-size: 0.9rem;
      cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
      vertical-align: middle; box-shadow: 0 2px 4px rgba(0,0,0,0.1); max-width: 100%;
    `;
    
    setupHeading.style.display = 'flex';
    setupHeading.style.flexWrap = 'wrap';
    setupHeading.style.alignItems = 'center';
    setupHeading.style.justifyContent = 'space-between';
    setupHeading.appendChild(qbBtn);
    if (!document.getElementById('qb-mobile-align-style')) {
      const style = document.createElement('style');
      style.id = 'qb-mobile-align-style';
      style.textContent = `
        @media (max-width: 640px) {
          .qb-add-btn {
            display: flex !important;
            width: 100% !important;
            margin: 12px 0 0 0 !important;
            padding: 10px 14px !important;
            border-radius: 8px !important;
          }
        }
      `;
      document.head.appendChild(style);
    }

    const modalHTML = `
      <div id="qb-modal" style="display: none; position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.65); backdrop-filter: blur(8px); z-index: 99999; align-items: center; justify-content: center; font-family: 'Inter', system-ui, sans-serif;">
        <style id="qb-custom-styles">
          #qb-results::-webkit-scrollbar { width: 8px; }
          #qb-results::-webkit-scrollbar-track { background: rgba(15, 23, 42, 0.5); border-radius: 4px; }
          #qb-results::-webkit-scrollbar-thumb { background: rgba(6, 182, 212, 0.5); border-radius: 4px; }
          #qb-results::-webkit-scrollbar-thumb:hover { background: rgba(6, 182, 212, 0.8); }

          .qb-input { background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(6, 182, 212, 0.3); color: #fff; border-radius: 6px; padding: 8px 12px; outline: none; transition: all 0.3s ease; }
          .qb-input:focus { border-color: #06b6d4; box-shadow: 0 0 8px rgba(6, 182, 212, 0.4); }
          .qb-input option { background: #0f172a; color: #fff; }

          .qb-card { transition: all 0.3s ease; border-left: 3px solid #06b6d4; background: radial-gradient(circle at top right, rgba(6, 182, 212, 0.08), transparent 60%), rgba(30, 41, 59, 0.5); border-radius: 8px; padding: 14px; display: flex; flex-direction: column; gap: 8px; border-top: 1px solid rgba(255,255,255,0.05); border-right: 1px solid rgba(255,255,255,0.05); border-bottom: 1px solid rgba(255,255,255,0.05); }
          .qb-card:hover { transform: translateY(-2px); box-shadow: 0 4px 15px rgba(0, 0, 0, 0.4), 0 0 12px rgba(6, 182, 212, 0.25); border-color: rgba(6, 182, 212, 0.4); background: radial-gradient(circle at top right, rgba(6, 182, 212, 0.15), transparent 70%), rgba(30, 41, 59, 0.7); }

          .qb-btn { background: linear-gradient(135deg, #0d9488, #0891b2); color: #fff; border: none; padding: 6px 14px; border-radius: 6px; font-size: 0.85rem; font-weight: 600; cursor: pointer; transition: all 0.3s ease; text-shadow: 0 1px 2px rgba(0,0,0,0.2); align-self: flex-start; margin-top: 4px; }
          .qb-btn:hover:not(:disabled) { box-shadow: 0 0 12px rgba(6, 182, 212, 0.6); transform: scale(1.03); }
          .qb-btn:active:not(:disabled) { transform: scale(0.97); }
          .qb-btn.success { background: rgba(16, 185, 129, 0.1); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.3); box-shadow: 0 0 10px rgba(16, 185, 129, 0.1); text-shadow: none; cursor: default; opacity: 0.9; }
          .qb-btn.success:hover { transform: none; box-shadow: 0 0 10px rgba(16, 185, 129, 0.1); }

          .qb-badge { background: rgba(6, 182, 212, 0.15); color: #22d3ee; border: 1px solid rgba(6, 182, 212, 0.3); padding: 4px 12px; border-radius: 20px; font-size: 0.75rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; }
          .qb-badge.subject { background: rgba(139, 92, 246, 0.15); color: #c4b5fd; border-color: rgba(139, 92, 246, 0.3); }

          #qb-close:hover { color: #ef4444 !important; }

          .qb-card-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 6px; gap: 8px; }
          @media (max-width: 640px) {
            #qb-export-pdf-btn { width: 100%; margin-top: 8px !important; }
            #qb-search-btn { width: 100%; margin-top: 4px !important; }
          }
        </style>
        <div id="qb-modal-content" style="background: rgba(9, 17, 25, 0.92); backdrop-filter: blur(16px); border-radius: 12px; width: 90%; max-width: 750px; height: 85vh; display: flex; flex-direction: column; overflow: hidden; color: #e2e8f0; border: 1px solid rgba(6, 182, 212, 0.2); box-shadow: 0 10px 40px rgba(0,0,0,0.6), 0 0 25px rgba(6, 182, 212, 0.15);">
          <div style="background: rgba(9, 17, 25, 0.95); padding: 20px; border-bottom: 1px solid rgba(6, 182, 212, 0.15); flex-shrink: 0; z-index: 10;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
              <h3 style="margin: 0; font-size: 1.4rem; color: #fff; text-shadow: 0 0 10px rgba(6, 182, 212, 0.4);">Question Bank</h3>
              <button type="button" id="qb-close" style="background: none; border: none; font-size: 1.8rem; cursor: pointer; color: #94a3b8; transition: color 0.2s;">&times;</button>
            </div>
            <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
              <input type="text" id="qb-search" class="qb-input" placeholder="Search questions..." style="flex: 1; min-width: 120px;" />
              <select id="qb-type" class="qb-input" style="flex: 1; min-width: 120px;">
                <option value="">All Types</option>
                <option value="mcq">MCQ</option>
                <option value="true_false">True/False</option>
                <option value="fill_blank">Fill in the Blanks</option>
                <option value="match_following">Match the Following</option>
                <option value="numerical">Numericals</option>
                <option value="assertion_reason">Assertion & Reason</option>
              </select>
              <button type="button" id="qb-search-btn" class="qb-btn" style="margin-top: 0;">Search</button>
            </div>
            <div id="qb-stats" style="font-size: 0.85rem; color: #94a3b8; margin-top: 12px; display: none;"></div>
            
            <div id="qb-export-toolbar" style="display: none; flex-wrap: wrap; gap: 12px; justify-content: space-between; align-items: center; margin-top: 16px; padding: 10px 14px; background: rgba(255,255,255,0.03); border: 1px solid rgba(6, 182, 212, 0.2); border-radius: 8px;">
              <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; color: #e2e8f0; font-size: 0.9rem; font-weight: 500; user-select: none;">
                <input type="checkbox" id="qb-export-select-all" style="width: 16px; height: 16px; cursor: pointer; accent-color: #06b6d4; margin: 0;">
                Select All
              </label>
              <button type="button" id="qb-export-pdf-btn" class="qb-btn" style="margin-top: 0; background: linear-gradient(135deg, #4f46e5, #4338ca); box-shadow: 0 2px 8px rgba(79, 70, 229, 0.3); border: 1px solid rgba(79, 70, 229, 0.5);">Export Selected PDF</button>
            </div>
          </div>
          <div id="qb-results" style="flex: 1; overflow-y: auto; padding: 20px; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); gap: 14px; align-content: start;">
            <p style="text-align: center; color: #94a3b8; padding: 20px; grid-column: 1 / -1;">Search for questions to add to your test.</p>
          </div>
        </div>
      </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHTML);

    const modal = document.getElementById('qb-modal');
    const closeBtn = document.getElementById('qb-close');
    const searchBtn = document.getElementById('qb-search-btn');
    const searchInput = document.getElementById('qb-search');
    const typeSelect = document.getElementById('qb-type');
    const statsEl = document.getElementById('qb-stats');
    const resultsContainer = document.getElementById('qb-results');
    const exportToolbar = document.getElementById('qb-export-toolbar');
    const selectAllCb = document.getElementById('qb-export-select-all');
    const exportPdfBtn = document.getElementById('qb-export-pdf-btn');

    window._qbExportSelected = window._qbExportSelected || new Map();

    selectAllCb.addEventListener('change', (e) => {
      const isChecked = e.target.checked;
      document.querySelectorAll('.qb-export-checkbox').forEach(cb => {
        cb.checked = isChecked;
        const qId = parseInt(cb.value, 10);
        const q = window._qbCurrentViewQuestionsMap && window._qbCurrentViewQuestionsMap.get(qId);
        if (isChecked && q) window._qbExportSelected.set(qId, q);
        else window._qbExportSelected.delete(qId);
      });
    });

    exportPdfBtn.addEventListener('click', () => {
      if (window._qbExportSelected.size === 0) {
        if (window.showAlertModal) window.showAlertModal({ title: 'Export Empty', message: 'Please select at least one question to export.', type: 'warning' });
        else alert('Please select at least one question to export.');
        return;
      }
      generatePDFExport(Array.from(window._qbExportSelected.values()));
    });

    function generatePDFExport(questions) {
      const win = window.open('', '_blank');
      if (!win) {
        alert("Pop-up blocked. Please allow pop-ups to generate the PDF.");
        return;
      }
      
      let html = `
        <!DOCTYPE html>
        <html>
        <head>
          <title>Question Bank Export</title>
          <style>
            body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; line-height: 1.6; color: #111; max-width: 800px; margin: 0 auto; padding: 20px; }
            h1 { text-align: center; border-bottom: 2px solid #222; padding-bottom: 12px; margin-bottom: 24px; font-size: 1.8rem; }
            .question-item { margin-bottom: 32px; page-break-inside: avoid; border-bottom: 1px dashed #ccc; padding-bottom: 20px; }
            .question-item:last-child { border-bottom: none; }
            .meta { font-size: 0.85rem; color: #555; margin-bottom: 12px; font-weight: bold; text-transform: uppercase; background: #f1f5f9; display: inline-block; padding: 4px 8px; border-radius: 4px; }
            .q-text { font-size: 1.1rem; margin-bottom: 16px; }
            .mcq-options { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 12px; }
            .mcq-option { background: #f8fafc; padding: 10px; border-radius: 6px; border: 1px solid #e2e8f0; }
            .match-table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            .match-table th, .match-table td { border: 1px solid #cbd5e1; padding: 10px; text-align: left; }
            .match-table th { background: #f1f5f9; }
            .q-img { max-width: 100%; max-height: 250px; margin-top: 12px; display: block; border-radius: 6px; border: 1px solid #e2e8f0; }
            @media print {
              body { margin: 0; padding: 15mm; max-width: 100%; }
              .question-item { page-break-inside: avoid; }
              button { display: none; }
            }
          </style>
        </head>
        <body>
          <h1>Question Bank Export</h1>
      `;

      questions.forEach((q, index) => {
        const qTypeMap = { 'mcq':'MCQ', 'true_false':'True/False', 'fill_blank':'Fill in the Blank', 'numerical':'Numerical', 'assertion_reason':'Assertion & Reason', 'match_following':'Match the Following' };
        const qType = qTypeMap[q.question_type] || 'MCQ';
        const subject = escapeHtml(q.subject_name || (q.Test ? q.Test.subject : 'No Subject'));
        
        html += `<div class="question-item">`;
        html += `<div class="meta">${index + 1}. [${qType}] &bull; ${subject}</div>`;
        
        if (q.question_type === 'assertion_reason') {
           html += `<div class="q-text"><strong>Assertion (A):</strong><br> ${escapeHtml(q.assertion_text || '')}</div>`;
           html += `<div class="q-text"><strong>Reason (R):</strong><br> ${escapeHtml(q.reason_text || '')}</div>`;
        } else {
           html += `<div class="q-text">${escapeHtml(q.question || '')}</div>`;
        }

        if (q.image_url) {
          html += `<img src="${escapeHtml(q.image_url)}" class="q-img">`;
        }

        if (q.question_type === 'mcq') {
          html += `<div class="mcq-options">`;
          ['a','b','c','d'].forEach(opt => {
            const text = q['option_' + opt];
            const img = q['option_' + opt + '_image_url'];
            html += `<div class="mcq-option"><strong>${opt.toUpperCase()}.</strong> ${escapeHtml(text || '')}`;
            if (img) html += `<br><img src="${escapeHtml(img)}" class="q-img" style="max-height:120px;">`;
            html += `</div>`;
          });
          html += `</div>`;
        } else if (q.question_type === 'match_following') {
          let left = [], right = [];
          try { left = JSON.parse(q.match_left_json || '[]'); } catch(e){}
          try { right = JSON.parse(q.match_right_json || '[]'); } catch(e){}
          
          html += `<table class="match-table"><tr><th style="width: 50%">Column A</th><th style="width: 50%">Column B</th></tr>`;
          for (let i = 0; i < 4; i++) {
             const lText = left[i] ? `${i+1}. ${escapeHtml(left[i])}` : '';
             const rText = right[i] ? `${String.fromCharCode(65+i)}. ${escapeHtml(right[i])}` : '';
             if (lText || rText) {
               html += `<tr><td>${lText}</td><td>${rText}</td></tr>`;
             }
          }
          html += `</table>`;
        }

        html += `</div>`;
      });

      html += `
        <script>
          window.onload = function() {
            setTimeout(() => { window.print(); }, 500);
          };
        </script>
        </body></html>
      `;

      win.document.open();
      win.document.write(html);
      win.document.close();
    }
    
    let originalQbBodyOverflow = '';
    function openQbModal() {
      originalQbBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      modal.style.display = 'flex';
    }
    function closeQbModal() {
      modal.style.display = 'none';
      document.body.style.overflow = originalQbBodyOverflow;
    }

    qbBtn.addEventListener('click', () => {
      const currentClassSelect = document.querySelector('select[name="class_id"]');
      const classCheckboxes = document.querySelectorAll('input[name="class_ids[]"]:checked');
      const currentSubjectSelect = document.querySelector('select[name="subject_id"]');

      if (currentClassSelect && !currentClassSelect.value) {
        if (window.showAlertModal) window.showAlertModal({ title: 'Validation Error', message: 'Please select a Class in the Test Details section first.', type: 'warning' });
        else alert('Please select a Class in the Test Details section first.');
        return;
      }
      if (!currentClassSelect && document.querySelector('input[name="class_ids[]"]') && classCheckboxes.length === 0) {
        if (window.showAlertModal) window.showAlertModal({ title: 'Validation Error', message: 'Please select at least one Class in the Test Details section first.', type: 'warning' });
        else alert('Please select at least one Class in the Test Details section first.');
        return;
      }
      if (currentSubjectSelect && !currentSubjectSelect.value) {
        if (window.showAlertModal) window.showAlertModal({ title: 'Validation Error', message: 'Please select a Subject in the Test Details section first.', type: 'warning' });
        else alert('Please select a Subject in the Test Details section first.');
        return;
      }

      // 1. Fetch all question_ids already linked with current test (reads DOM to include DB + drafts)
      if (window.syncAddedQuestionIds) window.syncAddedQuestionIds();

      openQbModal();
      performSearch();
    });

    closeBtn.addEventListener('click', closeQbModal);

    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeQbModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.style.display === 'flex') {
        closeQbModal();
      }
    });

    searchBtn.addEventListener('click', performSearch);
    searchInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') performSearch(); });

    function escapeHtml(unsafe) {
      return (unsafe || '').replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
    }

    // 2. Store fetched IDs in frontend state
    window._qbAddedQuestionIds = window._qbAddedQuestionIds || new Set();

    window.syncAddedQuestionIds = () => {
      window._qbAddedQuestionIds.clear();
      
      // Step 1: Repair missing question_id fields from id fields (handles draft restore edge cases)
      document.querySelectorAll('input[name*="[id]"]:not([name*="[question_id]"])').forEach(idInput => {
        if (idInput.name && idInput.name.match(/questions\[\d+\]\[id\]/)) {
          const qIdName = idInput.name.replace('[id]', '[question_id]');
          let qIdInput = document.querySelector(`input[name="${qIdName}"]`);
          
          if (!qIdInput) {
            qIdInput = document.createElement('input');
            qIdInput.type = 'hidden';
            qIdInput.name = qIdName;
            qIdInput.value = idInput.value;
            idInput.parentNode.appendChild(qIdInput);
          } else if (!qIdInput.value && idInput.value) {
            qIdInput.value = idInput.value;
          }
        }
      });

      // Step 2: Extract all valid question_ids
      document.querySelectorAll('input[name$="[question_id]"]').forEach(el => {
        const id = parseInt(el.value, 10);
        if (!isNaN(id) && id > 0) {
          window._qbAddedQuestionIds.add(id);

          // Synchronously re-apply visual locks using the cached IDs
          if (window._qbLockedCache && window._qbLockedCache.has(id)) {
            const card = el.closest('.question-card, fieldset, .card.mb-4, [data-question-list] > *, #question-list > *');
            if (card) lockQuestionCard(card);
          }
        }
      });
    }

    async function performSearch() {
      // Immediately sync DOM state before search execution
      if (window.syncAddedQuestionIds) window.syncAddedQuestionIds();

      statsEl.style.display = 'none';
      resultsContainer.innerHTML = '<p style="text-align: center; color: #94a3b8; padding: 20px; grid-column: 1 / -1;">Searching...</p>';
      try {
        const params = new URLSearchParams();
        if (searchInput.value) params.append('query', searchInput.value);
        if (typeSelect.value) params.append('question_type', typeSelect.value);
        
        const currentClassSelect = document.querySelector('select[name="class_id"]');
        const classCheckboxes = document.querySelectorAll('input[name="class_ids[]"]:checked');
        const currentSubjectSelect = document.querySelector('select[name="subject_id"]');
        if (currentClassSelect && currentClassSelect.value) params.append('class_id', currentClassSelect.value);
        else if (classCheckboxes && classCheckboxes.length > 0) params.append('class_id', classCheckboxes[0].value);
        if (currentSubjectSelect && currentSubjectSelect.value) params.append('subject_id', currentSubjectSelect.value);

        const basePath = window.location.pathname.startsWith('/teacher') ? '/teacher' : '/admin';
        const res = await fetch(`${basePath}/api/question-bank?${params.toString()}`);
        if (!res.ok) throw new Error('Search failed');
        const data = await res.json();
        
        // Force rebuild of tracked IDs directly from DOM right before rendering
        if (window.syncAddedQuestionIds) window.syncAddedQuestionIds();

        if (!data.questions || data.questions.length === 0) {
          resultsContainer.innerHTML = '<p style="text-align: center; color: #94a3b8; padding: 20px; grid-column: 1 / -1;">No questions found.</p>';
          exportToolbar.style.display = 'none';
          return;
        }

        exportToolbar.style.display = 'flex';
        resultsContainer.innerHTML = '';
        
        const alreadyAddedCount = data.questions.filter(q => window._qbAddedQuestionIds.has(q.id)).length;
        statsEl.innerHTML = `${data.questions.length} Questions Found &bull; <span style="color: #10b981;">${alreadyAddedCount} Added To Test</span>`;
        statsEl.style.display = 'block';

        window._qbCurrentViewQuestionsMap = new Map();
        data.questions.forEach(q => window._qbCurrentViewQuestionsMap.set(q.id, q));
        
        selectAllCb.checked = false;
        
        data.questions.forEach(q => {
          const card = document.createElement('div');
          card.className = 'qb-card';

          const qTypeMap = { 'mcq':'MCQ', 'true_false':'True/False', 'fill_blank':'Fill in the Blank', 'numerical':'Numerical', 'assertion_reason':'Assertion & Reason', 'match_following':'Match the Following' };
          const qTypeBadge = qTypeMap[q.question_type] || 'MCQ';

          const subjectName = q.subject_name || (q.Test ? q.Test.subject : 'No Subject');

          // 3. While rendering question cards: Check frontend state
          const isAdded = window._qbAddedQuestionIds.has(q.id);
          const isExportSelected = window._qbExportSelected.has(q.id);
          const btnClass = isAdded ? 'qb-btn success' : 'qb-btn';
          const btnText = isAdded ? 'Added ✓' : '+ Add';
          const btnDisabled = isAdded ? 'disabled' : '';

          card.innerHTML = `
            <div class="qb-card-header">
              <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                <span class="qb-badge">${qTypeBadge}</span>
                <span class="qb-badge subject">${escapeHtml(subjectName)}</span>
              </div>
              <label style="display: flex; align-items: center; gap: 6px; flex-shrink: 0; color: #94a3b8; font-size: 0.85rem; cursor: pointer; user-select: none;">
                <input type="checkbox" class="qb-export-checkbox" value="${q.id}" ${isExportSelected ? 'checked' : ''} style="cursor: pointer; accent-color: #06b6d4; width: 16px; height: 16px; margin: 0;">
                Export
              </label>
            </div>
            <div title="${escapeHtml(q.question)}" style="font-weight: 400; font-size: 0.95rem; color: #f1f5f9; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; flex: 1;">${escapeHtml(q.question)}</div>
            <button type="button" class="${btnClass} add-qb-btn" ${btnDisabled}>${btnText}</button>
          `;
          
          const addBtn = card.querySelector('.add-qb-btn');
          const exportCb = card.querySelector('.qb-export-checkbox');

          exportCb.addEventListener('change', (e) => {
            if (e.target.checked) window._qbExportSelected.set(q.id, q);
            else window._qbExportSelected.delete(q.id);
            
            const allVisible = document.querySelectorAll('.qb-export-checkbox');
            selectAllCb.checked = allVisible.length > 0 && Array.from(allVisible).every(cb => cb.checked);
          });

          if (!isAdded) {
            addBtn.addEventListener('click', () => {
              if (window._qbAddedQuestionIds.has(q.id)) return; // Prevent double add
              
              const success = addQuestionToForm(q);
              if (success !== false) {
                // Instantly update frontend state
                window._qbAddedQuestionIds.add(q.id);
                addBtn.textContent = 'Added ✓';
                addBtn.disabled = true;
                addBtn.className = 'qb-btn success add-qb-btn';
                const count = parseInt(statsEl.querySelector('span').innerText) + 1;
                statsEl.querySelector('span').innerText = `${count} Added To Test`;
              }
            });
          }
          resultsContainer.appendChild(card);
        });
      } catch (err) {
        resultsContainer.innerHTML = '<p style="text-align: center; color: #ef4444; padding: 20px; grid-column: 1 / -1;">Error fetching questions. Please try again.</p>';
      }
    }

    function addQuestionToForm(q) {
      let qList = window._qbNativeList || document.querySelector('[data-question-list], #question-list, .question-list, #questions-container');
      if (!qList) {
        const anyInput = document.querySelector('textarea[name*="question"], select[name*="question_type"]');
        if (anyInput) {
          const card = anyInput.closest('.card, .question-card, fieldset, .mb-4');
          if (card) qList = card.parentElement;
        }
      }

      if (!qList) {
        if (window.showAlertModal) window.showAlertModal({ title: 'System Error', message: 'Question list container missing. Please add a blank question manually first so the system can locate it.', type: 'error' });
        else alert('Error: Question list container missing. Please add a blank question manually first so the system can locate it.');
        return false;
      }

      const existingCards = Array.from(qList.children);

      // REUSABLE POPULATION LOGIC
      const populateCard = (newCard) => {
        const setInputValue = (nameSuffix, val) => {
          let el = newCard.querySelector(`[name$="${nameSuffix}"]`);
          // Dynamically inject a hidden field if missing for IDs
          if (!el && (nameSuffix === '[question_id]' || nameSuffix === '[id]')) {
            el = document.createElement('input');
            el.type = 'hidden';
            const baseInput = newCard.querySelector('[name*="[question]"]');
            const nameMatch = baseInput ? baseInput.name.match(/(questions\[\d+\])/) : null;
            el.name = nameMatch ? `${nameMatch[1]}${nameSuffix}` : `questions[${Date.now()}]${nameSuffix}`;
            newCard.appendChild(el);
          }
          if (el) {
            el.value = val || '';
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          }
        };

        // This is the key change: we are setting the question_id from the master bank
        setInputValue('[id]', q.id);
        setInputValue('[question_id]', q.id); 

        setInputValue('[question_type]', q.question_type);
        setInputValue('[question]', q.question);
        setInputValue('[explanation]', q.explanation);
        setInputValue('[image_url]', q.image_url);

        const imgPreview = newCard.querySelector('.question-img-preview');
        if (imgPreview && q.image_url) {
          imgPreview.src = q.image_url;
          imgPreview.style.display = 'block';
        }

        if (q.question_type === 'mcq') {
          const setOption = (letter, val, imgUrl) => {
            setInputValue(`[option_${letter}]`, val);
            setInputValue(`[option_${letter}_image_url]`, imgUrl);
            const optImgPreview = newCard.querySelector(`.option-${letter}-img-preview`);
            if (optImgPreview && imgUrl) {
              optImgPreview.src = imgUrl;
              optImgPreview.style.display = 'block';
            }
          };
          setOption('a', q.option_a, q.option_a_image_url);
          setOption('b', q.option_b, q.option_b_image_url);
          setOption('c', q.option_c, q.option_c_image_url);
          setOption('d', q.option_d, q.option_d_image_url);
          setInputValue('[correct_answer]', q.correct_answer || 'A');
        }

        if (q.question_type === 'true_false' || q.question_type === 'fill_blank') {
           setInputValue('[correct_answer]', q.correct_answer);
        }

        if (q.question_type === 'numerical') {
           setInputValue('[correct_answer]', q.correct_answer);
           setInputValue('[numerical_tolerance]', q.numerical_tolerance);
           setInputValue('[numerical_unit]', q.numerical_unit);
        }

        if (q.question_type === 'assertion_reason') {
           setInputValue('[assertion_text]', q.assertion_text);
           setInputValue('[reason_text]', q.reason_text);
           setInputValue('[correct_answer]', q.correct_answer || 'A');
        }

        if (q.question_type === 'match_following') {
           try {
             const leftList = JSON.parse(q.match_left_json || '[]');
             const rightList = JSON.parse(q.match_right_json || '[]');
             const mapping = JSON.parse(q.correct_answer || '{}');
             
             const leftInputs = newCard.querySelectorAll(`[name$="[match_left][]"]`);
             const rightInputs = newCard.querySelectorAll(`[name$="[match_right][]"]`);
             const mapSelects = newCard.querySelectorAll(`[name$="[correct_match][]"]`);

             for (let i = 0; i < 4; i++) {
               if (leftInputs[i] && leftList[i]) { leftInputs[i].value = leftList[i]; leftInputs[i].dispatchEvent(new Event('input', {bubbles: true})); }
               else setInputValue(`[match_left][${i}]`, leftList[i]);

               if (rightInputs[i] && rightList[i]) { rightInputs[i].value = rightList[i]; rightInputs[i].dispatchEvent(new Event('input', {bubbles: true})); }
               else setInputValue(`[match_right][${i}]`, rightList[i]);

               if (mapSelects[i] && mapping[i]) { mapSelects[i].value = mapping[i]; mapSelects[i].dispatchEvent(new Event('change', {bubbles: true})); }
               else setInputValue(`[correct_match][${i}]`, mapping[i]);
             }
           } catch(e) {}
        }

        newCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      };

      // SMART CHECK: Is the last existing card completely blank?
      if (existingCards.length > 0) {
        const lastCard = existingCards[existingCards.length - 1];
        const qInput = lastCard.querySelector('textarea[name$="[question]"], input[name$="[question]"]');
        if (qInput && !qInput.value.trim()) {
          // Reuse the blank card directly!
          populateCard(lastCard);
              
              // Explicit post-import synchronization
              setTimeout(() => {
                if (typeof window.syncAddedQuestionIds === 'function') window.syncAddedQuestionIds();
                if (typeof window.restoreImagePreviews === 'function') window.restoreImagePreviews();
                if (q.is_locked) {
                  if (window._qbLockedCache) window._qbLockedCache.add(q.id);
                  if (lastCard) lastCard.dataset.questionLocked = 'true';
                  lockQuestionCard(lastCard);
                }
                if (typeof window.applyQuestionLocks === 'function') window.applyQuestionLocks();
              }, 50);
          return true;
        }
      }

      // If no blank card is found, mark existing cards and generate a new one
      existingCards.forEach(c => c.dataset.qbExisting = 'true');

      let nativeAddBtn = window._qbNativeAddBtn || document.querySelector('[data-add-question]');
      if (!nativeAddBtn) {
        nativeAddBtn = Array.from(document.querySelectorAll('button, a, input[type="button"]')).find(el => {
          if (el.classList.contains('qb-add-btn') || el.closest('#qb-modal')) return false;
          if (el.id && el.id.toLowerCase().includes('add-question')) return true;
          if (el.getAttribute('onclick') && el.getAttribute('onclick').toLowerCase().includes('addquestion')) return true;
          const text = (el.value || el.textContent || '').toLowerCase();
          return text.includes('add') && (text.includes('question') || text.includes('new')) && text.length < 30;
        });
      }

      const templateEl = document.querySelector('[data-question-template], #question-template, .question-template');

      // Execute Fallback Hierarchy
      if (nativeAddBtn) {
        nativeAddBtn.click();
      } else if (templateEl) {
        const index = qList.children.length;
        const template = templateEl.innerHTML.replaceAll('__INDEX__', index);
        qList.insertAdjacentHTML('beforeend', template);
      } else if (qList.children.length > 0) {
        const index = qList.children.length;
        const clone = qList.lastElementChild.cloneNode(true);
        clone.innerHTML = clone.innerHTML.replace(/\[\d+\]/g, `[${index}]`);
        qList.appendChild(clone);
      } else {
        if (window.showAlertModal) window.showAlertModal({ title: 'System Error', message: 'Could not locate the native Add Question button or HTML template on the page.', type: 'error' });
        else alert('Error: Could not locate the native Add Question button or HTML template on the page.');
        return false;
      }

      let checkCount = 0;
      const populateInterval = setInterval(() => {
        checkCount++;
        const allCards = Array.from(qList.children);
        const newCard = allCards.find(c => !c.dataset.qbExisting);

        if (newCard) {
          clearInterval(populateInterval);
          allCards.forEach(c => delete c.dataset.qbExisting);
          populateCard(newCard);
          
          // Explicit post-import synchronization
          setTimeout(() => {
            if (typeof window.syncAddedQuestionIds === 'function') window.syncAddedQuestionIds();
            if (typeof window.restoreImagePreviews === 'function') window.restoreImagePreviews();
            if (q.is_locked) {
              if (window._qbLockedCache) window._qbLockedCache.add(q.id);
              if (newCard) newCard.dataset.questionLocked = 'true';
              lockQuestionCard(newCard);
            }
            if (typeof window.applyQuestionLocks === 'function') window.applyQuestionLocks();
          }, 50);
        } else if (checkCount > 50) { 
          clearInterval(populateInterval);
          console.error('Could not find the newly created card.');
        }
      }, 100);
      return true;
    }
  }
}());
