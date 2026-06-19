import type { FillPlan, FormFieldSnapshot, FormSnapshot } from '../types';
import { applyAdapterSpecialField, enhanceSnapshotWithAdapters } from './site-adapters';

export function scanPageForm(): FormSnapshot {
  function clean(value: string): string {
    return value.replace(/\s+/g, ' ').trim();
  }

  function asLabelText(value?: string | null): string | undefined {
    if (!value) return undefined;
    const text = clean(value)
      .replace(/^[*＊\s]+/, '')
      .replace(/[*＊\s]+$/, '');
    if (!text || text.length > 120) return undefined;
    if (/^(请选择|请选择一个|please select|select|choose|请输入|input)$/i.test(text)) return undefined;
    return text;
  }

  function cssEscape(value: string): string {
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
    return value.replace(/["\\#.:,[\]>+~*^$|=()\s]/g, '\\$&');
  }

  function isVisible(element: HTMLElement): boolean {
    if (element instanceof HTMLInputElement && ['hidden', 'submit', 'button', 'reset', 'image'].includes(element.type)) return false;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const documentHasLayout = document.documentElement.getBoundingClientRect().width > 0;
    return style.display !== 'none' && style.visibility !== 'hidden' && (!documentHasLayout || (rect.width > 0 && rect.height > 0));
  }

  function getKind(element: HTMLElement): FormFieldSnapshot['kind'] {
    const tag = element.tagName.toLowerCase();
    const role = element.getAttribute('role')?.toLowerCase();
    if (element.isContentEditable) return 'contenteditable';
    if (role === 'checkbox') return 'checkbox';
    if (role === 'radio') return 'radio';
    if (role === 'textbox') return 'textarea';
    if (role === 'combobox' || element.getAttribute('aria-haspopup') === 'listbox') return 'select';
    if (tag === 'textarea') return 'textarea';
    if (tag === 'select') return 'select';
    if (tag !== 'input') return 'unknown';

    const type = ((element as HTMLInputElement).type || 'text').toLowerCase();
    if (['email', 'tel', 'url', 'number', 'date', 'file', 'radio', 'checkbox'].includes(type)) {
      return type as FormFieldSnapshot['kind'];
    }
    return 'text';
  }

  function getLabel(element: HTMLElement): string | undefined {
    const id = element.getAttribute('id');
    if (id) {
      const label = document.querySelector(`label[for="${cssEscape(id)}"]`);
      const text = label ? asLabelText(textWithoutControls(label as HTMLElement)) : undefined;
      if (text) return text;
    }

    const wrappingLabel = element.closest('label');
    const wrappingText = wrappingLabel ? asLabelText(textWithoutControls(wrappingLabel as HTMLElement)) : undefined;
    if (wrappingText) return wrappingText;

    const labelledBy = element.getAttribute('aria-labelledby');
    if (labelledBy) {
      const text = labelledBy
        .split(/\s+/)
        .map((labelId) => document.getElementById(labelId)?.textContent || '')
        .join(' ');
      const labelledText = asLabelText(text);
      if (labelledText) return labelledText;
    }

    const ariaLabel = asLabelText(element.getAttribute('aria-label'));
    if (ariaLabel) return ariaLabel;

    return findNearbyLabel(element);
  }

  function getNearbyText(element: HTMLElement): string | undefined {
    const parts = [
      getLabel(element),
      ...ancestorTextCandidates(element, 4),
    ].filter(Boolean);
    const text = clean([...new Set(parts)].join(' | '));
    return text.slice(0, 240) || undefined;
  }

  function textWithoutControls(element: HTMLElement): string {
    const clone = element.cloneNode(true) as HTMLElement;
    clone.querySelectorAll([
      'input',
      'textarea',
      'select',
      'button',
      'option',
      '[role="option"]',
      '[role="listbox"]',
      'script',
      'style',
      'svg',
    ].join(', ')).forEach((node) => node.remove());
    return clean(clone.textContent || '');
  }

  function ancestorTextCandidates(element: HTMLElement, maxDepth: number): string[] {
    const candidates: string[] = [];
    let current = element.parentElement;
    let depth = 0;
    while (current && current !== document.body && depth < maxDepth) {
      const text = asLabelText(textWithoutControls(current));
      if (text) candidates.push(text);
      current = current.parentElement;
      depth += 1;
    }
    return candidates;
  }

  function findNearbyLabel(element: HTMLElement): string | undefined {
    const labelledSelector = [
      'label',
      '[class*="label" i]',
      '[class*="title" i]',
      '[class*="name" i]',
      '[data-testid*="label" i]',
      '[data-test*="label" i]',
    ].join(', ');

    let current: HTMLElement | null = element.parentElement;
    let depth = 0;
    while (current && current !== document.body && depth < 5) {
      const explicit = Array.from(current.querySelectorAll<HTMLElement>(labelledSelector))
        .filter((candidate) => candidate !== element && !candidate.contains(element))
        .filter((candidate) => candidate.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)
        .map((candidate) => asLabelText(textWithoutControls(candidate)))
        .filter((text): text is string => Boolean(text))
        .at(-1);
      if (explicit) return explicit;

      const previous = previousSiblingText(element, current);
      if (previous) return previous;

      const ownText = asLabelText(textWithoutControls(current));
      if (ownText) return ownText;

      current = current.parentElement;
      depth += 1;
    }

    return undefined;
  }

  function previousSiblingText(element: HTMLElement, boundary: HTMLElement): string | undefined {
    let current: Element | null = element;
    while (current && current.parentElement && current.parentElement !== boundary) {
      current = current.parentElement;
    }

    let sibling = current?.previousElementSibling as HTMLElement | null;
    while (sibling) {
      const text = asLabelText(textWithoutControls(sibling));
      if (text) return text;
      sibling = sibling.previousElementSibling as HTMLElement | null;
    }

    return undefined;
  }

  function getOptions(element: HTMLElement): Array<{ label: string; value: string }> {
    if (element instanceof HTMLSelectElement) {
      return Array.from(element.options).map((option) => ({
        label: clean(option.textContent || option.label || option.value),
        value: option.value,
      }));
    }

    if (element instanceof HTMLInputElement && (element.type === 'radio' || element.type === 'checkbox') && element.name) {
      return Array.from(document.querySelectorAll<HTMLInputElement>(`input[name="${cssEscape(element.name)}"]`)).map((input) => ({
        label: getLabel(input) || input.value,
        value: input.value || 'on',
      }));
    }

    const role = element.getAttribute('role')?.toLowerCase();
    if (role === 'radio' || role === 'checkbox') {
      const group = element.closest('[role="radiogroup"], [role="group"], fieldset, form');
      const selector = `[role="${role}"]`;
      const candidates = Array.from((group || document).querySelectorAll<HTMLElement>(selector));
      return candidates.map((candidate) => ({
        label: clean(candidate.textContent || candidate.getAttribute('aria-label') || candidate.getAttribute('data-value') || ''),
        value: candidate.getAttribute('data-value') || candidate.getAttribute('value') || clean(candidate.textContent || candidate.getAttribute('aria-label') || ''),
      })).filter((option) => option.label || option.value);
    }

    if (getKind(element) === 'select') {
      const controls = element.getAttribute('aria-controls') || element.getAttribute('aria-owns');
      const listbox = controls ? document.getElementById(controls) : undefined;
      const scope = listbox || element.closest('[role="combobox"], [role="listbox"], [data-testid], [class*="select"], [class*="dropdown"]') || document;
      const options = Array.from(scope.querySelectorAll<HTMLElement>('[role="option"], [data-value], option'));
      const collected = options.map((option) => ({
        label: clean(option.textContent || option.getAttribute('aria-label') || option.getAttribute('data-label') || ''),
        value: option.getAttribute('data-value') || option.getAttribute('value') || clean(option.textContent || option.getAttribute('aria-label') || ''),
      })).filter((option) => option.label || option.value);
      return uniqueOptions(collected);
    }

    return [];
  }

  function uniqueOptions(options: Array<{ label: string; value: string }>): Array<{ label: string; value: string }> {
    const seen = new Set<string>();
    return options.filter((option) => {
      const key = `${option.label}::${option.value}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function getCurrentValue(element: HTMLElement): string | boolean | undefined {
    if (element instanceof HTMLInputElement) {
      if (element.type === 'checkbox' || element.type === 'radio') return element.checked;
      return element.value || undefined;
    }
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) return element.value || undefined;
    if (element.isContentEditable) return element.textContent || undefined;
    if (element.getAttribute('role') === 'checkbox' || element.getAttribute('role') === 'radio') return element.getAttribute('aria-checked') === 'true';
    if (getKind(element) === 'select') return element.getAttribute('aria-valuetext') || element.getAttribute('aria-label') || element.textContent?.trim() || undefined;
    return undefined;
  }

  function stableSelector(element: HTMLElement): string | undefined {
    const test = (selector: string) => {
      try {
        return document.querySelectorAll(selector).length === 1;
      } catch {
        return false;
      }
    };

    const id = element.getAttribute('id');
    if (id && test(`#${cssEscape(id)}`)) return `#${cssEscape(id)}`;

    const name = element.getAttribute('name');
    const tag = element.tagName.toLowerCase();
    if (name && test(`${tag}[name="${cssEscape(name)}"]`)) return `${tag}[name="${cssEscape(name)}"]`;

    if (element instanceof HTMLInputElement && element.name && element.value && ['radio', 'checkbox'].includes(element.type)) {
      const selector = `${tag}[type="${cssEscape(element.type)}"][name="${cssEscape(element.name)}"][value="${cssEscape(element.value)}"]`;
      if (test(selector)) return selector;
    }

    for (const attribute of ['data-testid', 'data-test', 'data-qa', 'aria-label']) {
      const value = element.getAttribute(attribute);
      if (value && test(`${tag}[${attribute}="${cssEscape(value)}"]`)) return `${tag}[${attribute}="${cssEscape(value)}"]`;
    }

    const path: string[] = [];
    let current: Element | null = element;
    while (current && current.nodeType === Node.ELEMENT_NODE) {
      const currentTag = current.tagName.toLowerCase();
      const siblings = Array.from(current.parentElement?.children || []).filter((child) => child.tagName === current?.tagName);
      const index = siblings.indexOf(current) + 1;
      path.unshift(siblings.length > 1 ? `${currentTag}:nth-of-type(${index})` : currentTag);
      const selector = path.join(' > ');
      if (test(selector)) return selector;
      if (current === document.documentElement) break;
      current = current.parentElement;
    }

    const selector = path.join(' > ');
    return selector && test(selector) ? selector : undefined;
  }

  function snapshotField(element: HTMLElement, index: number): FormFieldSnapshot | undefined {
    const selector = stableSelector(element);
    if (!selector) return undefined;

    const input = element as HTMLInputElement;
    return {
      id: `field-${index + 1}`,
      selector,
      kind: getKind(element),
      label: getLabel(element),
      placeholder: 'placeholder' in element ? input.placeholder || undefined : undefined,
      name: 'name' in element ? input.name || undefined : undefined,
      inputType: element.tagName.toLowerCase() === 'input' ? input.type : undefined,
      ariaLabel: element.getAttribute('aria-label') || undefined,
      nearbyText: getNearbyText(element),
      required: Boolean((element as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).required),
      disabled: Boolean((element as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).disabled),
      readonly: Boolean((element as HTMLInputElement | HTMLTextAreaElement).readOnly),
      options: getOptions(element),
      currentValue: getCurrentValue(element),
    };
  }

  const fields = Array.from(document.querySelectorAll([
    'input',
    'textarea',
    'select',
    '[contenteditable="true"]',
    '[role="textbox"]',
    '[role="combobox"]',
    '[role="checkbox"]',
    '[role="radio"]',
    '[aria-haspopup="listbox"]',
  ].join(', ')))
    .filter((element) => isVisible(element as HTMLElement))
    .map((element, index) => snapshotField(element as HTMLElement, index))
    .filter((field): field is FormFieldSnapshot => Boolean(field));

  return enhanceSnapshotWithAdapters({
    url: location.href,
    title: document.title,
    capturedAt: new Date().toISOString(),
    fields,
  });
}

export function applyFillPlanToPage(plan: FillPlan): { applied: number; failed: Array<{ selector: string; reason: string }> } {
  function cssEscape(value: string): string {
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
    return value.replace(/["\\#.:,[\]>+~*^$|=()\s]/g, '\\$&');
  }

  function getLabel(element: HTMLElement): string | undefined {
    const id = element.getAttribute('id');
    if (id) {
      const label = document.querySelector(`label[for="${cssEscape(id)}"]`);
      if (label?.textContent?.trim()) return label.textContent.replace(/\s+/g, ' ').trim();
    }
    const wrappingLabel = element.closest('label');
    return wrappingLabel?.textContent?.replace(/\s+/g, ' ').trim() || undefined;
  }

  function dispatchEditingEvents(element: HTMLElement): void {
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    element.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
    const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
    descriptor?.set?.call(element, value);
  }

  function setChecked(element: HTMLInputElement, checked: boolean): void {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked');
    descriptor?.set?.call(element, checked);
    dispatchEditingEvents(element);
  }

  function toBoolean(value: string | boolean | string[]): boolean {
    if (typeof value === 'boolean') return value;
    const text = Array.isArray(value) ? value.join(' ') : value;
    return /^(true|yes|y|1|on|checked|同意|是)$/i.test(text.trim());
  }

  function textValue(value: string | boolean | string[]): string {
    return Array.isArray(value) ? value[0] || '' : String(value);
  }

  function normalizeText(value: string): string {
    return value
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[._\-:：/\\|()[\]{}'"“”‘’,，。]/g, '');
  }

  function optionMatches(option: { label: string; value: string }, value: string): boolean {
    const wanted = normalizeText(value);
    const label = normalizeText(option.label);
    const optionValue = normalizeText(option.value);
    return Boolean(wanted) && (
      wanted === label
      || wanted === optionValue
      || label.includes(wanted)
      || wanted.includes(label)
      || optionValue.includes(wanted)
      || wanted.includes(optionValue)
    );
  }

  function selectOption(element: HTMLSelectElement, value: string | boolean | string[]): boolean {
    const values = Array.isArray(value) ? value.map(String) : [String(value)];
    const options = Array.from(element.options).map((option) => ({
      element: option,
      label: option.textContent?.trim() || option.label || option.value,
      value: option.value,
    }));
    const matches = values
      .map((target) => options.find((option) => option.value === target || option.label === target) || options.find((option) => optionMatches(option, target)))
      .filter((option): option is typeof options[number] => Boolean(option));

    if (element.multiple) {
      element.selectedIndex = -1;
      matches.forEach((match) => {
        match.element.selected = true;
      });
      dispatchEditingEvents(element);
      return matches.length > 0;
    }

    const match = matches[0];
    if (!match) return false;
    element.value = match.value;
    match.element.selected = true;
    dispatchEditingEvents(element);
    return true;
  }

  function optionText(element: HTMLElement): string {
    return `${element.textContent || ''} ${element.getAttribute('aria-label') || ''} ${element.getAttribute('data-value') || ''} ${element.getAttribute('value') || ''}`.trim();
  }

  function clickMatchingVisibleOption(value: string): boolean {
    const documentHasLayout = document.documentElement.getBoundingClientRect().width > 0;
    const options = Array.from(document.querySelectorAll<HTMLElement>('[role="option"], [role="menuitem"], [data-value]'))
      .filter((candidate) => {
        const rect = candidate.getBoundingClientRect();
        const style = getComputedStyle(candidate);
        return style.display !== 'none' && style.visibility !== 'hidden' && (!documentHasLayout || (rect.width > 0 && rect.height > 0));
      });
    const match = options.find((candidate) => normalizeText(optionText(candidate)) === normalizeText(value))
      || options.find((candidate) => normalizeText(optionText(candidate)).includes(normalizeText(value)));
    if (!match) return false;
    match.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    match.click();
    match.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    dispatchEditingEvents(match);
    return true;
  }

  function setAriaChecked(element: HTMLElement, checked: boolean): void {
    element.setAttribute('aria-checked', checked ? 'true' : 'false');
    if (checked) element.click();
    dispatchEditingEvents(element);
  }

  function setCustomSelectValue(element: HTMLElement, value: string | boolean | string[]): boolean {
    const target = textValue(value);
    element.focus();
    element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    element.click();

    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      setNativeValue(element, target);
      dispatchEditingEvents(element);
      element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    }

    if (clickMatchingVisibleOption(target)) return true;
    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    dispatchEditingEvents(element);
    return true;
  }

  function setElementValue(element: HTMLElement, value: string | boolean | string[]): boolean {
    if ((element as HTMLInputElement).disabled || (element as HTMLTextAreaElement).readOnly) return false;

    if (element.getAttribute('role') === 'combobox' || element.getAttribute('aria-haspopup') === 'listbox') {
      return setCustomSelectValue(element, value);
    }

    if (element instanceof HTMLInputElement) {
      if (element.type === 'checkbox') {
        setChecked(element, toBoolean(value));
        return true;
      }
      if (element.type === 'radio') {
        const targetValue = textValue(value);
        const group = Array.from(document.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${cssEscape(element.name)}"]`));
        const match = group.find((input) => input.value === targetValue || getLabel(input) === targetValue)
          || group.find((input) => optionMatches({ label: getLabel(input) || input.value, value: input.value }, targetValue));
        if (!match) return false;
        setChecked(match, true);
        return true;
      }
      if (element.type === 'file') return false;
      setNativeValue(element, Array.isArray(value) ? value.join(', ') : String(value));
      dispatchEditingEvents(element);
      return true;
    }

    if (element instanceof HTMLTextAreaElement) {
      setNativeValue(element, Array.isArray(value) ? value.join('\n') : String(value));
      dispatchEditingEvents(element);
      return true;
    }

    if (element instanceof HTMLSelectElement) {
      return selectOption(element, value);
    }

    if (element.isContentEditable) {
      element.textContent = Array.isArray(value) ? value.join('\n') : String(value);
      dispatchEditingEvents(element);
      return true;
    }

    const role = element.getAttribute('role');
    if (role === 'checkbox') {
      setAriaChecked(element, toBoolean(value));
      return true;
    }
    if (role === 'radio') {
      const target = textValue(value);
      const group = Array.from((element.closest('[role="radiogroup"], [role="group"], fieldset, form') || document).querySelectorAll<HTMLElement>('[role="radio"]'));
      const match = group.find((candidate) => optionMatches({ label: candidate.textContent?.trim() || candidate.getAttribute('aria-label') || '', value: candidate.getAttribute('data-value') || candidate.getAttribute('value') || candidate.textContent?.trim() || '' }, target));
      if (!match) return false;
      setAriaChecked(match, true);
      return true;
    }
    if (role === 'combobox' || element.getAttribute('aria-haspopup') === 'listbox') {
      return setCustomSelectValue(element, value);
    }

    return false;
  }

  let applied = 0;
  const failed: Array<{ selector: string; reason: string }> = [];

  for (const item of plan.items) {
    const element = document.querySelector(item.selector) as HTMLElement | null;
    if (!element) {
      failed.push({ selector: item.selector, reason: 'Element not found.' });
      continue;
    }
    if (item.kind === 'file') {
      failed.push({ selector: item.selector, reason: 'File inputs must be handled manually by the user.' });
      continue;
    }

    const ok = applyAdapterSpecialField(item, item.value, document) || setElementValue(element, item.value);
    if (ok) applied += 1;
    else failed.push({ selector: item.selector, reason: 'Unsupported or disabled field.' });
  }

  return { applied, failed };
}
