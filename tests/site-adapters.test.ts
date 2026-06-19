import { describe, expect, it } from 'vitest';
import { enhanceSnapshotWithAdapters, registeredSiteAdapterIds } from '../src/content/site-adapters';
import type { FormSnapshot } from '../src/types';

const baseSnapshot: FormSnapshot = {
  url: 'https://app.mokahr.com/campus_apply/acme/1',
  title: 'Moka',
  capturedAt: '2026-06-19T00:00:00.000Z',
  fields: [{
    id: 'field-1',
    selector: '#company',
    kind: 'text',
    label: '公司名称',
    required: true,
    disabled: false,
    readonly: false,
    options: [],
  }],
};

describe('site adapters', () => {
  it('registers target adapters', () => {
    expect(registeredSiteAdapterIds()).toEqual(expect.arrayContaining(['moka', 'beisen', 'nowcoder', 'generic-ats']));
  });

  it('matches and enhances Moka snapshots', () => {
    document.body.innerHTML = '<div data-reactroot><form><input /></form></div>';
    const locationLike = new URL('https://app.mokahr.com/campus_apply/acme/1') as unknown as Location;

    const snapshot = enhanceSnapshotWithAdapters(baseSnapshot, locationLike, document);

    expect(snapshot.adapterId).toBe('moka');
    expect(snapshot.fields[0]?.adapterMeta?.adapterId).toBe('moka');
    expect(snapshot.fields[0]?.semanticHints?.[0]?.semantic).toBe('work.company');
  });
});
