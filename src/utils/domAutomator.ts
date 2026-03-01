/**
 * DOM Automator Utility for Navigation
 */

/**
 * Attempt to force-open the hidden vertical navbar on PCS.
 * Since we don't have the exact selectors, we use a heuristic approach to find
 * common toggle buttons (hamburger menu icons, expand buttons, etc.) and click them.
 */
export function forceOpenNavbar(): boolean {
  console.log('[DOM Automator] Attempting to force-open navbar...');
  
  // Potential selectors for a navbar toggle
  const toggleSelectors = [
    'button.navbar-toggler', 
    '.menu-toggle', 
    '.c-header-toggler',
    '.c-sidebar-minimizer',
    '[aria-label="Toggle navigation"]',
    '.sidebar-toggle',
    '#menu-button',
    '.ant-menu-unfold', // Ant Design common classes
    '.el-menu-unfold'   // Element UI common classes
  ];

  for (const selector of toggleSelectors) {
    const el = document.querySelector(selector) as HTMLElement;
    if (el && el.offsetParent !== null) { // if visible
      el.click();
      console.log(`[DOM Automator] Clicked toggle via selector: ${selector}`);
      return true;
    }
  }

  // Fallback: look for SVG/icons that might represent a menu
  const icons = Array.from(document.querySelectorAll('svg, i, span.icon'));
  for (const icon of icons) {
    const parent = icon.closest('button, a, div[role="button"]') as HTMLElement;
    if (parent && parent.className.toLowerCase().includes('menu') && parent.offsetParent !== null) {
      parent.click();
      console.log('[DOM Automator] Clicked menu icon fallback.');
      return true;
    }
  }

  console.log('[DOM Automator] Could not find a toggle button to open navbar.');
  return false;
}

/**
 * Navigate to a section by finding a link or button that contains specific text.
 * @param text The visible text to search for (e.g. "Real-Time Cargo Tracking")
 */
export function navigateByText(text: string): boolean {
  console.log(`[DOM Automator] Attempting to navigate by text: "${text}"`);
  
  // Get all potential clickable elements
  const clickableElements = Array.from(document.querySelectorAll('a, button, [role="button"], [role="menuitem"], li.ant-menu-item, li.el-menu-item'));
  
  const textLower = text.toLowerCase();
  
  for (const el of clickableElements) {
    const elText = (el.textContent || '').toLowerCase().trim();
    if (elText.includes(textLower)) {
      console.log(`[DOM Automator] Found matching element for "${text}".`, el);
      
      // For CoreUI/Vue templates, if it's inside a closed dropdown, open it first
      const dropdown = el.closest('.c-sidebar-nav-dropdown');
      if (dropdown && !dropdown.classList.contains('c-show')) {
        const toggle = dropdown.querySelector('.c-sidebar-nav-dropdown-toggle') as HTMLElement;
        if (toggle) {
          console.log('[DOM Automator] Opening parent dropdown first.');
          toggle.click();
        }
      }

      // Click the element itself (wrap in a slight timeout if UI needs to transition)
      setTimeout(() => {
        (el as HTMLElement).click();
      }, 50);

      return true;
    }
  }
  
  console.log(`[DOM Automator] No element found containing text: "${text}".`);
  return false;
}

/**
 * Auto-fill a form field by finding a label containing specific text.
 * @param labelText The text of the label (e.g. "Bill of Lading", "Container Number")
 * @param value The value to fill
 */
export function fillFormByLabel(labelText: string, value: string): boolean {
  console.log(`[DOM Automator] Attempting to fill form field for label: "${labelText}"`);
  
  const labels = Array.from(document.querySelectorAll('label, .ant-form-item-label, .el-form-item__label'));
  const targetLabel = labels.find(l => (l.textContent || '').toLowerCase().includes(labelText.toLowerCase()));
  
  if (targetLabel) {
    let input: HTMLInputElement | HTMLTextAreaElement | null = null;
    
    // Check if label has a 'for' attribute
    if (targetLabel instanceof HTMLLabelElement && targetLabel.htmlFor) {
      input = document.getElementById(targetLabel.htmlFor) as HTMLInputElement;
    }
    
    // If not found by 'for', look for the nearest input within the same form group or parent
    if (!input) {
      const parent = targetLabel.closest('.form-group, .ant-form-item, .el-form-item, div');
      if (parent) {
        input = parent.querySelector('input, textarea');
      }
    }
    
    if (input) {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      console.log(`[DOM Automator] Successfully filled input for "${labelText}"`);
      return true;
    }
  }
  
  console.log(`[DOM Automator] Could not find input for label: "${labelText}"`);
  return false;
}

/**
 * Safety rail: Only block form submissions that were triggered programmatically
 * by the extension's DOM automator. Native user-initiated submissions pass through.
 */
export function preventAutoSubmit() {
  console.log('[DOM Automator] Safety rails active: extension-triggered submissions require confirmation.');
  
  document.addEventListener('submit', (e) => {
    if ((window as any).__pcsChatSubmitPending && !(window as any).__pcsChatSubmitAllowed) {
      e.preventDefault();
      e.stopPropagation();
      console.warn('[DOM Automator] BLOCKED extension-triggered submission. Awaiting chat confirmation.');
    }
  }, true);
}

/**
 * Explicitly submit a form after user confirmation in the Chat UI.
 */
/**
 * Mark that the extension is about to trigger a submission (so the safety rail can intercept).
 */
export function markPendingSubmit() {
  (window as any).__pcsChatSubmitPending = true;
}

/**
 * Explicitly submit a form after user confirmation in the Chat UI.
 */
export function executeConfirmedSubmit(submitButtonText: string = 'Submit') {
  console.log('[DOM Automator] User confirmed. Executing form submission.');
  (window as any).__pcsChatSubmitAllowed = true;
  
  const success = navigateByText(submitButtonText);
  if (!success) {
    const form = document.querySelector('form');
    if (form) form.submit();
  }
  
  setTimeout(() => {
    (window as any).__pcsChatSubmitAllowed = false;
    (window as any).__pcsChatSubmitPending = false;
  }, 1000);
}
