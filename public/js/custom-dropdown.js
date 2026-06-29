/* AcademyOS Global Dropdown Behavior Handler */
document.addEventListener('DOMContentLoaded', () => {
  initAcademyOsSelects();
  
  // Setup MutationObserver to automatically convert dynamically added selects (e.g. from Question Bank)
  const observer = new MutationObserver((mutations) => {
    let shouldInit = false;
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          if (node.tagName === 'SELECT' || node.querySelector('select')) {
            shouldInit = true;
            break;
          }
        }
      }
      if (shouldInit) break;
    }
    if (shouldInit) {
      initAcademyOsSelects();
    }
  });
  
  observer.observe(document.body, { childList: true, subtree: true });
});

window.initAcademyOsSelects = function() {
  document.querySelectorAll('select:not(.aos-initialized):not([data-no-aos])').forEach(select => {
    // Skip if hidden by something else, but allow if it's already wrapped
    if (select.style.display === 'none' && !select.classList.contains('aos-initialized')) return;
    if (select.closest('.aos-select-wrapper')) return;

    select.classList.add('aos-initialized');
    select.style.display = 'none';

    const isMulti = select.multiple;
    const wrapper = document.createElement('div');
    wrapper.className = 'aos-select-wrapper';
    if (isMulti) wrapper.classList.add('aos-multi-select');
    
    const display = document.createElement('div');
    display.className = 'aos-select-display';
    display.tabIndex = 0;
    display.setAttribute('role', 'combobox');
    display.setAttribute('aria-haspopup', 'listbox');
    display.setAttribute('aria-expanded', 'false');
    
    const valueContainer = document.createElement('div');
    valueContainer.className = 'aos-select-value';
    
    const arrow = document.createElement('div');
    arrow.className = 'aos-select-arrow';
    arrow.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>`;
    
    display.appendChild(valueContainer);
    display.appendChild(arrow);
    wrapper.appendChild(display);
    
    select.parentNode.insertBefore(wrapper, select);
    wrapper.appendChild(select);
    
    // Absolute panel attached to body to prevent container clipping
    const panel = document.createElement('div');
    panel.className = 'aos-select-panel';
    panel.setAttribute('role', 'listbox');
    document.body.appendChild(panel);
    
    let optionsMap = new Map();
    
    function renderOptions() {
      panel.innerHTML = '';
      optionsMap.clear();
      let hasOptions = false;
      
      Array.from(select.options).forEach((opt, index) => {
        if (opt.style.display === 'none') return;
        
        hasOptions = true;
        const item = document.createElement('div');
        item.className = 'aos-select-option';
        item.setAttribute('role', 'option');
        if (opt.disabled) item.classList.add('aos-disabled');
        if (opt.selected) {
          item.classList.add('aos-selected');
          item.setAttribute('aria-selected', 'true');
        } else {
          item.setAttribute('aria-selected', 'false');
        }
        
        if (isMulti) {
          const cb = document.createElement('div');
          cb.className = 'aos-checkbox';
          if (opt.selected) cb.classList.add('checked');
          item.appendChild(cb);
        }
        
        const textSpan = document.createElement('span');
        textSpan.textContent = opt.text;
        item.appendChild(textSpan);
        
        item.dataset.value = opt.value;
        item.dataset.index = index;
        
        if (!opt.disabled) {
          item.addEventListener('click', (e) => {
            e.stopPropagation();
            if (isMulti) {
              opt.selected = !opt.selected;
              updateDisplay();
              renderOptions();
            } else {
              select.value = opt.value;
              updateDisplay();
              closePanel();
            }
            select.dispatchEvent(new Event('change', { bubbles: true }));
            select.dispatchEvent(new Event('input', { bubbles: true }));
          });
        }
        optionsMap.set(index, item);
        panel.appendChild(item);
      });
      
      if (!hasOptions) {
        panel.innerHTML = '<div class="aos-select-empty">No options available</div>';
      }
    }

    function updateDisplay() {
      if (isMulti) {
        const selectedOptions = Array.from(select.selectedOptions);
        if (selectedOptions.length === 0) {
          valueContainer.innerHTML = `<span style="color: #94a3b8">${select.getAttribute('data-placeholder') || select.getAttribute('placeholder') || 'Select options...'}</span>`;
        } else {
          valueContainer.innerHTML = '<div class="aos-multi-tags"></div>';
          const tagsContainer = valueContainer.querySelector('.aos-multi-tags');
          selectedOptions.forEach(opt => {
            const tag = document.createElement('div');
            tag.className = 'aos-tag';
            tag.innerHTML = `<span>${opt.text}</span><span class="aos-tag-remove">&times;</span>`;
            tag.querySelector('.aos-tag-remove').addEventListener('click', (e) => {
              e.stopPropagation();
              opt.selected = false;
              updateDisplay();
              if (panel.classList.contains('aos-show')) renderOptions();
              select.dispatchEvent(new Event('change', { bubbles: true }));
              select.dispatchEvent(new Event('input', { bubbles: true }));
            });
            tagsContainer.appendChild(tag);
          });
        }
      } else {
        const selected = select.options[select.selectedIndex];
        if (selected) {
          valueContainer.textContent = selected.text;
          if (selected.value === '' || selected.disabled) {
             valueContainer.style.color = '#94a3b8';
          } else {
             valueContainer.style.color = '#fff';
          }
        } else {
          valueContainer.innerHTML = `<span style="color: #94a3b8">Select...</span>`;
        }
      }
    }

    // Sync from native to custom (captures dynamic DOM changes like chained dropdowns)
    const selectObserver = new MutationObserver(() => {
      updateDisplay();
      if (panel.classList.contains('aos-show')) renderOptions();
    });
    selectObserver.observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'value'] });

    select.addEventListener('change', () => {
      updateDisplay();
      if (panel.classList.contains('aos-show')) renderOptions();
    });

    let isOpen = false;
    function positionPanel() {
      const rect = display.getBoundingClientRect();
      const panelHeight = panel.offsetHeight;
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      
      panel.style.width = `${rect.width}px`;
      panel.style.left = `${rect.left}px`;
      
      if (spaceBelow < 250 && spaceAbove > spaceBelow) {
        panel.style.top = `${rect.top - panelHeight - 8}px`; // Above
      } else {
        panel.style.top = `${rect.bottom + 8}px`; // Below
      }
    }

    function openPanel() {
      if (select.disabled || wrapper.style.pointerEvents === 'none') return;
      document.querySelectorAll('.aos-select-panel.aos-show').forEach(p => {
        if (p !== panel) {
           p.classList.remove('aos-show');
           const trigger = document.querySelector(`[data-aos-owns="${p.id}"]`);
           if(trigger) trigger.classList.remove('aos-open');
        }
      });
      panel.style.display = 'block';
      renderOptions();
      panel.classList.add('aos-show');
      display.classList.add('aos-open');
      display.setAttribute('aria-expanded', 'true');
      isOpen = true;
      if (!panel.id) panel.id = 'aos-panel-' + Math.random().toString(36).substr(2, 9);
      display.dataset.aosOwns = panel.id;
      positionPanel();
      window.addEventListener('scroll', positionPanel, true);
      window.addEventListener('resize', positionPanel);
    }

    function closePanel() {
      panel.classList.remove('aos-show');
      display.classList.remove('aos-open');
      display.setAttribute('aria-expanded', 'false');
      isOpen = false;
      setTimeout(() => { if (!isOpen) panel.style.display = 'none'; }, 200);
      window.removeEventListener('scroll', positionPanel, true);
      window.removeEventListener('resize', positionPanel);
    }

    display.addEventListener('click', (e) => { e.stopPropagation(); isOpen ? closePanel() : openPanel(); });
    document.addEventListener('click', (e) => { if (isOpen && !wrapper.contains(e.target) && !panel.contains(e.target)) closePanel(); });
    
    // Keyboard Accessibility
    display.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { 
        closePanel(); 
      }
      else if (e.key === 'Enter' || e.key === ' ') { 
        e.preventDefault(); 
        if (isOpen) {
          const highlighted = panel.querySelector('.aos-highlighted');
          if (highlighted) {
            highlighted.click();
          } else {
            closePanel();
          }
        } else {
          openPanel(); 
        }
      }
      else if (isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const options = Array.from(panel.querySelectorAll('.aos-select-option:not(.aos-disabled)'));
        if (!options.length) return;
        let currentIndex = options.findIndex(o => o.classList.contains('aos-highlighted'));
        if (currentIndex !== -1) options[currentIndex].classList.remove('aos-highlighted');
        if (e.key === 'ArrowDown') currentIndex = (currentIndex + 1) % options.length;
        else currentIndex = (currentIndex - 1 + options.length) % options.length;
        const nextOpt = options[currentIndex];
        nextOpt.classList.add('aos-highlighted');
        nextOpt.scrollIntoView({ block: 'nearest' });
      }
    });
    updateDisplay();
  });
};