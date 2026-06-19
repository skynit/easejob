import type { FieldKind, FillPlanItem, FormFieldSnapshot, FormSnapshot } from '../types';
import { attachSemanticHints } from '../lib/field-semantics';

export interface SiteAdapter {
  id: string;
  match(location: Location, document: Document): boolean;
  enhanceSnapshot(snapshot: FormSnapshot, document: Document): FormSnapshot;
  applySpecialField?(field: FormFieldSnapshot | FillPlanItem, value: string | boolean | string[], document: Document): boolean;
}

const ADAPTERS: SiteAdapter[] = [
  createMokaAdapter(),
  createBeisenAdapter(),
  createNowcoderAdapter(),
  createGenericAtsAdapter(),
];

export function enhanceSnapshotWithAdapters(snapshot: FormSnapshot, location: Location = window.location, document: Document = window.document): FormSnapshot {
  const adapter = ADAPTERS.find((candidate) => candidate.match(location, document));
  const enhanced = adapter ? adapter.enhanceSnapshot(snapshot, document) : snapshot;
  return attachSemanticHints({
    ...enhanced,
    adapterId: adapter?.id || enhanced.adapterId || 'generic',
  });
}

export function applyAdapterSpecialField(field: FormFieldSnapshot | FillPlanItem, value: string | boolean | string[], document: Document = window.document): boolean {
  const adapterId = 'adapterMeta' in field ? field.adapterMeta?.adapterId : undefined;
  const adapter = ADAPTERS.find((candidate) => candidate.id === adapterId)
    || ADAPTERS.find((candidate) => candidate.match(window.location, document));
  return Boolean(adapter?.applySpecialField?.(field, value, document));
}

export function registeredSiteAdapterIds(): string[] {
  return ADAPTERS.map((adapter) => adapter.id);
}

function createMokaAdapter(): SiteAdapter {
  return {
    id: 'moka',
    match(location, document) {
      return /mokahr|moka/i.test(location.hostname + location.href)
        || Boolean(document.querySelector('[class*="moka" i], [class*="mokahr" i], [data-reactroot]'));
    },
    enhanceSnapshot(snapshot) {
      return enhanceCommonSnapshot(snapshot, 'moka');
    },
    applySpecialField(field, value, document) {
      return applyCommonSpecialField(field, value, document);
    },
  };
}

function createBeisenAdapter(): SiteAdapter {
  return {
    id: 'beisen',
    match(location, document) {
      return /beisen|italent/i.test(location.hostname + location.href)
        || Boolean(document.querySelector('[class*="beisen" i], [class*="ats" i]'));
    },
    enhanceSnapshot(snapshot) {
      return enhanceCommonSnapshot(snapshot, 'beisen');
    },
    applySpecialField(field, value, document) {
      return applyCommonSpecialField(field, value, document);
    },
  };
}

function createNowcoderAdapter(): SiteAdapter {
  return {
    id: 'nowcoder',
    match(location) {
      return /nowcoder|牛客/i.test(location.hostname + decodeURIComponent(location.href));
    },
    enhanceSnapshot(snapshot) {
      return enhanceCommonSnapshot(snapshot, 'nowcoder');
    },
    applySpecialField(field, value, document) {
      return applyCommonSpecialField(field, value, document);
    },
  };
}

function createGenericAtsAdapter(): SiteAdapter {
  return {
    id: 'generic-ats',
    match(_location, document) {
      return Boolean(document.querySelector('form, input, textarea, select, [role="combobox"]'));
    },
    enhanceSnapshot(snapshot) {
      return enhanceCommonSnapshot(snapshot, 'generic-ats');
    },
    applySpecialField(field, value, document) {
      return applyCommonSpecialField(field, value, document);
    },
  };
}

function enhanceCommonSnapshot(snapshot: FormSnapshot, adapterId: string): FormSnapshot {
  return {
    ...snapshot,
    adapterId,
    fields: snapshot.fields.map((field) => ({
      ...field,
      label: normalizeLabel(field.label || inferLabelFromNearby(field.nearbyText)),
      kind: normalizeFieldKind(field),
      adapterMeta: {
        ...field.adapterMeta,
        adapterId,
        componentType: inferComponentType(field),
        groupLabel: inferGroupLabel(field.nearbyText),
      },
    })),
  };
}

function normalizeFieldKind(field: FormFieldSnapshot): FieldKind {
  const text = `${field.label || ''} ${field.name || ''} ${field.placeholder || ''} ${field.nearbyText || ''}`.toLowerCase();
  if (field.kind === 'text' && field.options.length > 0) return 'select';
  if (/(至今|present|current)/i.test(text) && field.kind === 'checkbox') return 'checkbox';
  if (/(年月|月份|month|year|日期|date)/i.test(text) && field.kind === 'text') return 'text';
  return field.kind;
}

function inferComponentType(field: FormFieldSnapshot): string | undefined {
  const text = `${field.label || ''} ${field.name || ''} ${field.placeholder || ''} ${field.nearbyText || ''}`.toLowerCase();
  if (field.kind === 'select' || field.options.length > 0) return 'choice';
  if (/(年月|月份|month|year|日期|date)/i.test(text)) return 'date-part';
  if (/(至今|present|current)/i.test(text)) return 'current-checkbox';
  if (field.kind === 'radio' || field.kind === 'checkbox') return 'choice';
  return undefined;
}

function inferGroupLabel(text?: string): string | undefined {
  if (!text) return undefined;
  const first = text.split(/[|｜]/)[0]?.trim();
  return first && first.length <= 80 ? first : undefined;
}

function inferLabelFromNearby(text?: string): string | undefined {
  if (!text) return undefined;
  const parts = text.split(/[|｜]/).map((part) => part.trim()).filter(Boolean);
  return parts.find((part) => part.length <= 40);
}

function normalizeLabel(label?: string): string | undefined {
  if (!label) return undefined;
  return label
    .replace(/^[*＊\s]+/, '')
    .replace(/[*＊\s]+$/, '')
    .replace(/\s+/g, ' ')
    .trim() || undefined;
}

function applyCommonSpecialField(field: FormFieldSnapshot | FillPlanItem, value: string | boolean | string[], document: Document): boolean {
  const element = document.querySelector(field.selector) as HTMLElement | null;
  if (!element) return false;

  const componentType = isFormFieldSnapshot(field) ? field.adapterMeta?.componentType : inferComponentTypeFromPlan(field);
  if (componentType === 'current-checkbox') return setCheckboxLike(element, toBoolean(value));
  if (componentType === 'date-part') return setTextLike(element, datePartValue(field, value));
  if (field.kind === 'select') return setChoiceLike(element, value, document);
  if (field.kind === 'radio') return setRadioLike(element, value, document);
  if (field.kind === 'checkbox' && Array.isArray(value)) return setCheckboxGroupLike(element, value, document);
  return false;
}

function inferComponentTypeFromPlan(field: FillPlanItem): string | undefined {
  const text = `${field.label || ''} ${field.source || ''} ${field.reason || ''}`.toLowerCase();
  if (/(至今|present|current|当前)/i.test(text)) return 'current-checkbox';
  if (/(startdate|enddate|日期|年月|month|year)/i.test(text)) return 'date-part';
  return undefined;
}

function isFormFieldSnapshot(field: FormFieldSnapshot | FillPlanItem): field is FormFieldSnapshot {
  return 'adapterMeta' in field || 'required' in field;
}

function setChoiceLike(element: HTMLElement, value: string | boolean | string[], document: Document): boolean {
  if (element instanceof HTMLSelectElement) return setNativeSelect(element, value);
  return setComboboxLike(element, textValue(value), document);
}

function setNativeSelect(element: HTMLSelectElement, value: string | boolean | string[]): boolean {
  const values = Array.isArray(value) ? value.map(String) : [String(value)];
  const options = Array.from(element.options).map((option) => ({
    element: option,
    label: option.textContent?.trim() || option.label || option.value,
    value: option.value,
  }));
  const matches = values
    .map((target) => options.find((option) => option.value === target || option.label === target) || options.find((option) => optionMatches(option, target)))
    .filter((option): option is typeof options[number] => Boolean(option));

  if (matches.length === 0) return false;
  if (element.multiple) {
    element.selectedIndex = -1;
    matches.forEach((match) => {
      match.element.selected = true;
    });
  } else {
    element.value = matches[0]!.value;
    matches[0]!.element.selected = true;
  }
  dispatchEditingEvents(element);
  return true;
}

function setComboboxLike(element: HTMLElement, value: string, document: Document): boolean {
  element.focus();
  element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  safeClick(element);

  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    setNativeValue(element, value);
    dispatchEditingEvents(element);
  }

  const listbox = controlledListbox(element, document);
  const option = findMatchingOption(value, listbox || document);
  if (option) {
    clickOption(option);
    return true;
  }

  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    dispatchEditingEvents(element);
    return true;
  }

  return false;
}

function setRadioLike(element: HTMLElement, value: string | boolean | string[], document: Document): boolean {
  if (element instanceof HTMLInputElement && element.type === 'radio') {
    const target = textValue(value);
    const group = Array.from(document.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${cssEscape(element.name)}"]`));
    const match = group.find((candidate) => optionMatches({ label: labelFor(candidate, document) || candidate.value, value: candidate.value }, target));
    if (!match) return false;
    setChecked(match, true);
    return true;
  }

  const target = textValue(value);
  const group = Array.from((element.closest('[role="radiogroup"], [role="group"], fieldset, form') || document).querySelectorAll<HTMLElement>('[role="radio"]'));
  const match = group.find((candidate) => optionMatches({
    label: candidate.textContent?.trim() || candidate.getAttribute('aria-label') || '',
    value: candidate.getAttribute('data-value') || candidate.getAttribute('value') || candidate.textContent?.trim() || '',
  }, target));
  if (!match) return false;
  setAriaChecked(match, true);
  return true;
}

function setCheckboxGroupLike(element: HTMLElement, values: string[], document: Document): boolean {
  if (!(element instanceof HTMLInputElement) || element.type !== 'checkbox' || !element.name) return false;
  const group = Array.from(document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][name="${cssEscape(element.name)}"]`));
  let applied = 0;
  for (const input of group) {
    const shouldCheck = values.some((value) => optionMatches({ label: labelFor(input, document) || input.value, value: input.value }, value));
    if (shouldCheck) {
      setChecked(input, true);
      applied += 1;
    }
  }
  return applied > 0;
}

function setCheckboxLike(element: HTMLElement, checked: boolean): boolean {
  if (element instanceof HTMLInputElement && element.type === 'checkbox') {
    setChecked(element, checked);
    return true;
  }
  if (element.getAttribute('role') === 'checkbox') {
    setAriaChecked(element, checked);
    return true;
  }
  const checkbox = element.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (checkbox) {
    setChecked(checkbox, checked);
    return true;
  }
  return false;
}

function setTextLike(element: HTMLElement, value: string): boolean {
  if (!value) return false;
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    setNativeValue(element, value);
    dispatchEditingEvents(element);
    return true;
  }
  return false;
}

function datePartValue(field: FormFieldSnapshot | FillPlanItem, value: string | boolean | string[]): string {
  const raw = textValue(value);
  const text = `${field.label || ''} ${isFormFieldSnapshot(field) ? field.nearbyText || '' : field.source || ''}`.toLowerCase();
  const year = raw.match(/\b(19|20)\d{2}\b/)?.[0];
  const month = raw.match(/(?:^|[^\d])([01]?\d)(?:月|[^\d]|$)/)?.[1];
  if (/(年|year)/i.test(text) && year) return year;
  if (/(月|month)/i.test(text) && month) return String(Number(month)).padStart(2, '0');
  return raw;
}

function controlledListbox(element: HTMLElement, document: Document): HTMLElement | undefined {
  const controls = element.getAttribute('aria-controls') || element.getAttribute('aria-owns');
  if (controls) return document.getElementById(controls) || undefined;
  return element.closest('[role="combobox"], [class*="select" i], [class*="dropdown" i]') as HTMLElement | null || undefined;
}

function findMatchingOption(value: string, root: ParentNode): HTMLElement | undefined {
  const documentHasLayout = document.documentElement.getBoundingClientRect().width > 0;
  return Array.from(root.querySelectorAll<HTMLElement>('[role="option"], [role="menuitem"], [data-value], li, [class*="option" i]'))
    .filter((candidate) => {
      const rect = candidate.getBoundingClientRect();
      const style = getComputedStyle(candidate);
      return style.display !== 'none' && style.visibility !== 'hidden' && (!documentHasLayout || (rect.width > 0 && rect.height > 0));
    })
    .find((candidate) => optionMatches({
      label: candidate.textContent?.trim() || candidate.getAttribute('aria-label') || '',
      value: candidate.getAttribute('data-value') || candidate.getAttribute('value') || candidate.textContent?.trim() || '',
    }, value));
}

function clickOption(option: HTMLElement): void {
  option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  safeClick(option);
  option.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
  dispatchEditingEvents(option);
}

function safeClick(element: HTMLElement): void {
  const button = element instanceof HTMLButtonElement ? element : undefined;
  const hadType = button?.hasAttribute('type') || false;
  const previousType = button?.getAttribute('type') || '';
  if (button && !hadType) button.type = 'button';
  element.click();
  if (button && !hadType) button.removeAttribute('type');
  else if (button) button.setAttribute('type', previousType);
}

function labelFor(element: HTMLElement, document: Document): string | undefined {
  const id = element.getAttribute('id');
  if (id) {
    const label = document.querySelector(`label[for="${cssEscape(id)}"]`);
    if (label?.textContent?.trim()) return label.textContent.replace(/\s+/g, ' ').trim();
  }
  return element.closest('label')?.textContent?.replace(/\s+/g, ' ').trim() || undefined;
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

function setAriaChecked(element: HTMLElement, checked: boolean): void {
  element.setAttribute('aria-checked', checked ? 'true' : 'false');
  if ((element.getAttribute('aria-checked') === 'true') !== checked) element.click();
  if (checked) element.click();
  dispatchEditingEvents(element);
}

function dispatchEditingEvents(element: HTMLElement): void {
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
  element.dispatchEvent(new Event('blur', { bubbles: true }));
}

function toBoolean(value: string | boolean | string[]): boolean {
  if (typeof value === 'boolean') return value;
  const text = Array.isArray(value) ? value.join(' ') : value;
  return /^(true|yes|y|1|on|checked|同意|是|至今|当前|present|current)$/i.test(text.trim());
}

function textValue(value: string | boolean | string[]): string {
  return Array.isArray(value) ? value[0] || '' : String(value);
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

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[._\-:：/\\|()[\]{}'"“”‘’,，。]/g, '');
}

function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
  return value.replace(/["\\#.:,[\]>+~*^$|=()\s]/g, '\\$&');
}
