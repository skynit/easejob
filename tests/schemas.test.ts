import { describe, expect, it } from 'vitest';
import { candidateProfileSchema, emptyCandidateProfile, fillPlanSchema } from '../src/schemas';

describe('schemas', () => {
  it('accepts the empty candidate profile default', () => {
    expect(candidateProfileSchema.parse(emptyCandidateProfile())).toEqual(emptyCandidateProfile());
  });

  it('validates fill plan confidence bounds', () => {
    expect(() => fillPlanSchema.parse({
      url: 'https://example.com',
      generatedAt: new Date().toISOString(),
      warnings: [],
      items: [{
        fieldId: 'field-1',
        selector: '#email',
        kind: 'email',
        value: 'dev@example.com',
        confidence: 1.2,
        source: 'basics.email',
        needsReview: false,
      }],
    })).toThrow();
  });

  it('normalizes common model shape drift in candidate profiles', () => {
    const parsed = candidateProfileSchema.parse({
      basics: { email: 'dev@example.com' },
      links: { GitHub: 'https://github.com/dev' },
      target: { roles: 'Frontend Engineer', locations: 'Shanghai' },
      work: [{ company: 'Acme', title: 'Engineer', highlights: 'Built form automation' }],
      skills: { primary: 'Vue', secondary: 'TypeScript' },
      customAnswers: { 'Why this role?': 'It matches my frontend automation work.' },
    });

    expect(parsed.links).toEqual([{ label: 'GitHub', url: 'https://github.com/dev' }]);
    expect(parsed.target.roles).toEqual(['Frontend Engineer']);
    expect(parsed.work.at(0)?.highlights).toEqual(['Built form automation']);
    expect(parsed.skills).toEqual(['Vue', 'TypeScript']);
    expect(parsed.customAnswers.at(0)).toEqual({
      question: 'Why this role?',
      answer: 'It matches my frontend automation work.',
    });
  });
});
