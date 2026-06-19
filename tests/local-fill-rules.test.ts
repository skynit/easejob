import { describe, expect, it } from 'vitest';
import { buildLocalRuleMatches } from '../src/lib/local-fill-rules';
import type { CandidateProfile, FormSnapshot } from '../src/types';

const profile: CandidateProfile = {
  basics: {
    fullName: '童泽辉',
    email: 'tz@example.com',
    phone: '13800138000',
    location: '广州',
  },
  links: [],
  target: {
    roles: ['后端开发'],
    locations: ['深圳'],
  },
  education: [{
    school: '华南农业大学',
    degree: '本科',
    major: '软件工程',
    startDate: '2022-09',
    endDate: '2026-07',
  }],
  work: [{
    company: '深圳瑞沃德生命科技股份有限公司',
    title: '开发实习生',
    startDate: '2025-05',
    endDate: '至今',
    current: true,
    highlights: ['OA 系统接口开发'],
  }],
  projects: [],
  skills: ['Java', 'Spring Boot'],
  certificates: [],
  languages: [],
  customAnswers: [],
};

function snapshot(fields: FormSnapshot['fields']): FormSnapshot {
  return {
    url: 'https://app.mokahr.com/campus_apply/acme/1',
    title: 'Moka',
    capturedAt: '2026-06-20T00:00:00.000Z',
    fields,
  };
}

describe('local fill rules', () => {
  it('builds deterministic matches from semantic hints', () => {
    const matches = buildLocalRuleMatches(snapshot([{
      id: 'field-1',
      selector: '#school',
      kind: 'text',
      label: '毕业院校',
      required: true,
      disabled: false,
      readonly: false,
      options: [],
      semanticHints: [{ fieldId: 'field-1', semantic: 'education.school', confidence: 0.92, reason: 'test' }],
    }]), profile);

    expect(matches[0]).toMatchObject({
      fieldId: 'field-1',
      value: '华南农业大学',
      source: 'education[0].school',
      needsReview: false,
    });
  });

  it('returns actual option values for degree selects', () => {
    const matches = buildLocalRuleMatches(snapshot([{
      id: 'field-1',
      selector: '#degree',
      kind: 'select',
      label: '学历',
      required: true,
      disabled: false,
      readonly: false,
      options: [
        { label: '请选择', value: '' },
        { label: '本科', value: 'bachelor' },
        { label: '硕士', value: 'master' },
      ],
      semanticHints: [{ fieldId: 'field-1', semantic: 'education.degree', confidence: 0.9, reason: 'test' }],
    }]), profile);

    expect(matches[0]?.value).toBe('bachelor');
  });

  it('formats date parts by nearby label', () => {
    const matches = buildLocalRuleMatches(snapshot([{
      id: 'field-1',
      selector: '#work-start-month',
      kind: 'text',
      label: '开始月份',
      required: true,
      disabled: false,
      readonly: false,
      options: [],
      semanticHints: [{ fieldId: 'field-1', semantic: 'work.startDate', confidence: 0.9, reason: 'test' }],
    }]), profile);

    expect(matches[0]?.value).toBe('05');
  });
});
