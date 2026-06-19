import { describe, expect, it } from 'vitest';
import { inferFieldSemanticHints } from '../src/lib/field-semantics';
import type { FormFieldSnapshot } from '../src/types';

function field(input: Partial<FormFieldSnapshot>): FormFieldSnapshot {
  return {
    id: 'field-1',
    selector: '#field',
    kind: 'text',
    required: false,
    disabled: false,
    readonly: false,
    options: [],
    ...input,
  };
}

describe('field semantics', () => {
  it('normalizes Chinese education aliases', () => {
    const hints = inferFieldSemanticHints(field({ label: '毕业院校' }));
    expect(hints[0]?.semantic).toBe('education.school');
  });

  it('normalizes English mixed aliases', () => {
    const hints = inferFieldSemanticHints(field({ label: 'Current employer / Company' }));
    expect(hints[0]?.semantic).toBe('work.company');
  });

  it('recognizes work current checkbox', () => {
    const hints = inferFieldSemanticHints(field({ kind: 'checkbox', label: '至今' }));
    expect(hints[0]?.semantic).toBe('work.current');
  });
});
