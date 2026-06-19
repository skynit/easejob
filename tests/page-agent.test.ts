import { describe, expect, it } from 'vitest';
import { applyFillPlanToPage, scanPageForm } from '../src/content/page-agent';
import type { FillPlan } from '../src/types';

describe('page agent', () => {
  it('scans labels, aria labels, selects, radios, and checkboxes', () => {
    document.body.innerHTML = `
      <form>
        <label for="full-name">Full Name</label>
        <input id="full-name" name="fullName" />
        <input aria-label="Email address" type="email" />
        <select id="role"><option value="fe">Frontend</option></select>
        <label><input type="radio" name="visa" value="yes" /> Yes</label>
        <label><input type="checkbox" name="agree" value="yes" /> Agree</label>
      </form>
    `;

    const snapshot = scanPageForm();

    expect(snapshot.fields).toHaveLength(5);
    expect(snapshot.fields.map((field) => field.kind)).toContain('email');
    expect(snapshot.fields.find((field) => field.selector === '#role')?.options[0]).toEqual({ label: 'Frontend', value: 'fe' });
  });

  it('applies text, select, and checkbox values with DOM events', () => {
    document.body.innerHTML = `
      <input id="name" />
      <select id="role"><option value="fe">Frontend</option><option value="be">Backend</option></select>
      <input id="agree" type="checkbox" />
    `;
    const changed: string[] = [];
    document.querySelectorAll('input, select').forEach((element) => {
      element.addEventListener('change', () => changed.push((element as HTMLElement).id));
    });

    const plan: FillPlan = {
      url: 'https://example.com',
      generatedAt: new Date().toISOString(),
      warnings: [],
      items: [
        { fieldId: 'field-1', selector: '#name', kind: 'text', value: 'Ada Lovelace', confidence: 0.99, source: 'basics.fullName', needsReview: false },
        { fieldId: 'field-2', selector: '#role', kind: 'select', value: 'be', confidence: 0.8, source: 'target.roles', needsReview: false },
        { fieldId: 'field-3', selector: '#agree', kind: 'checkbox', value: true, confidence: 0.9, source: 'consent', needsReview: true },
      ],
    };

    const result = applyFillPlanToPage(plan);

    expect(result.applied).toBe(3);
    expect((document.querySelector('#name') as HTMLInputElement).value).toBe('Ada Lovelace');
    expect((document.querySelector('#role') as HTMLSelectElement).value).toBe('be');
    expect((document.querySelector('#agree') as HTMLInputElement).checked).toBe(true);
    expect(changed).toEqual(['name', 'role', 'agree']);
  });

  it('matches select options by visible label when value differs', () => {
    document.body.innerHTML = `
      <select id="role">
        <option value="">Choose</option>
        <option value="be">Backend Engineer</option>
        <option value="fe">Frontend Engineer</option>
      </select>
    `;

    const plan: FillPlan = {
      url: 'https://example.com',
      generatedAt: new Date().toISOString(),
      warnings: [],
      items: [
        { fieldId: 'field-1', selector: '#role', kind: 'select', value: 'Backend Engineer', confidence: 0.8, source: 'target.roles', needsReview: false },
      ],
    };

    const result = applyFillPlanToPage(plan);

    expect(result.applied).toBe(1);
    expect((document.querySelector('#role') as HTMLSelectElement).value).toBe('be');
  });

  it('scans and applies custom combobox options', () => {
    document.body.innerHTML = `
      <button id="city" role="combobox" aria-controls="city-list">Choose city</button>
      <div id="city-list" role="listbox">
        <div role="option" data-value="sh">Shanghai</div>
        <div role="option" data-value="bj">Beijing</div>
      </div>
    `;
    const clicked: string[] = [];
    document.querySelectorAll('[role="option"]').forEach((option) => {
      option.addEventListener('click', () => clicked.push((option as HTMLElement).dataset.value || ''));
    });

    const snapshot = scanPageForm();
    const field = snapshot.fields.find((item) => item.selector === '#city');

    expect(field?.kind).toBe('select');
    expect(field?.options).toContainEqual({ label: 'Shanghai', value: 'sh' });

    const result = applyFillPlanToPage({
      url: 'https://example.com',
      generatedAt: new Date().toISOString(),
      warnings: [],
      items: [
        { fieldId: 'field-1', selector: '#city', kind: 'select', value: 'Shanghai', confidence: 0.8, source: 'target.locations', needsReview: false },
      ],
    });

    expect(result.applied).toBe(1);
    expect(clicked).toEqual(['sh']);
  });

  it('infers nearby form item labels and emits unique selectors for repeated layouts', () => {
    document.body.innerHTML = `
      <form>
        <section>
          <div class="form-item">
            <div class="field-label">公司名称</div>
            <div><label><input /></label></div>
          </div>
          <div class="form-item">
            <div class="field-label">职位名称</div>
            <div><label><input /></label></div>
          </div>
        </section>
      </form>
    `;

    const snapshot = scanPageForm();
    const selectors = snapshot.fields.map((field) => field.selector);

    expect(snapshot.fields.map((field) => field.label)).toEqual(['公司名称', '职位名称']);
    expect(new Set(selectors).size).toBe(selectors.length);
    selectors.forEach((selector) => {
      expect(document.querySelectorAll(selector)).toHaveLength(1);
    });
  });

  it('enhances repeated resume fields with adapter metadata and semantic hints', () => {
    document.body.innerHTML = `
      <form data-reactroot>
        <div class="moka-form-item">
          <div class="field-label">公司名称</div>
          <div><label><input /></label></div>
        </div>
        <div class="moka-form-item">
          <div class="field-label">至今</div>
          <label><span><input type="checkbox" /></span></label>
        </div>
      </form>
    `;

    const snapshot = scanPageForm();

    expect(snapshot.adapterId).toBe('moka');
    expect(snapshot.fields[0]?.semanticHints?.[0]?.semantic).toBe('work.company');
    expect(snapshot.fields[1]?.adapterMeta?.componentType).toBe('current-checkbox');
  });

  it('applies Moka-style current checkboxes and custom selects through adapter hooks', () => {
    document.body.innerHTML = `
      <form data-reactroot>
        <input id="current" type="checkbox" />
        <button id="degree" role="combobox" aria-controls="degree-list">请选择</button>
        <div id="degree-list" role="listbox">
          <div role="option" data-value="bachelor">本科</div>
          <div role="option" data-value="master">硕士</div>
        </div>
      </form>
    `;
    const clicked: string[] = [];
    document.querySelectorAll('[role="option"]').forEach((option) => {
      option.addEventListener('click', () => clicked.push((option as HTMLElement).dataset.value || ''));
    });

    const result = applyFillPlanToPage({
      url: 'https://app.mokahr.com/campus_apply/acme/1',
      generatedAt: new Date().toISOString(),
      warnings: [],
      items: [
        { fieldId: 'field-1', selector: '#current', kind: 'checkbox', label: '至今', value: true, confidence: 0.95, source: 'work[0].current', needsReview: false },
        { fieldId: 'field-2', selector: '#degree', kind: 'select', label: '学历', value: 'bachelor', confidence: 0.9, source: 'education[0].degree', needsReview: false },
      ],
    });

    expect(result.applied).toBe(2);
    expect((document.querySelector('#current') as HTMLInputElement).checked).toBe(true);
    expect(clicked).toEqual(['bachelor']);
  });
});
