import type { ApiTestResult, CandidateProfile, ExtensionSettings, FillPlan, FormFieldSnapshot, FormSnapshot, JobContext, MemoryMatch } from '../types';
import {
  candidateProfileSchema,
  deepSeekFillResponseSchema,
  deepSeekOptimizedResumeResponseSchema,
  deepSeekProfileResponseSchema,
} from '../schemas';
import { applyLocalRulesToFillPlan, buildLocalRuleMatches } from './local-fill-rules';

interface DeepSeekMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface JsonCallOptions {
  settings: ExtensionSettings;
  messages: DeepSeekMessage[];
}

async function callDeepSeekJson<T>(options: JsonCallOptions, parse: (value: unknown) => T): Promise<T> {
  if (!options.settings.apiKey?.trim()) {
    throw new Error('DeepSeek API Key is required. Open Options and add your own key first.');
  }

  const endpoint = `${options.settings.apiBaseUrl.replace(/\/$/, '')}/chat/completions`;
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const messages = attempt === 0
      ? options.messages
      : [
          ...options.messages,
          {
            role: 'user' as const,
            content: 'The previous answer was not valid JSON for the requested schema. Return valid JSON only.',
          },
        ];

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.settings.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: options.settings.model,
        messages,
        response_format: { type: 'json_object' },
        temperature: 0.2,
      }),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`DeepSeek request failed (${response.status}): ${text || response.statusText}`);
    }

    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') {
      throw new Error('DeepSeek response did not include message content.');
    }

    try {
      return parse(JSON.parse(content));
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error(`DeepSeek returned invalid JSON: ${String(lastError)}`);
}

export async function testDeepSeekConnection(settings: ExtensionSettings): Promise<ApiTestResult> {
  const result = await callDeepSeekJson(
    {
      settings,
      messages: [
        {
          role: 'system',
          content: 'You are a health check endpoint. Return JSON only.',
        },
        {
          role: 'user',
          content: 'Return exactly this JSON shape: {"ok": true, "message": "pong"}. This is an API connection test.',
        },
      ],
    },
    (value) => {
      if (!value || typeof value !== 'object') throw new Error('Health check response is not an object.');
      const record = value as Record<string, unknown>;
      return {
        ok: record.ok === true,
        model: settings.model,
        message: typeof record.message === 'string' ? record.message : 'ok',
      };
    },
  );

  if (!result.ok) throw new Error('DeepSeek API responded, but the health check JSON was not accepted.');
  return result;
}

export async function parseResumeProfile(settings: ExtensionSettings, resumeText: string): Promise<CandidateProfile> {
  const normalizedResumeText = resumeText.trim();
  if (normalizedResumeText.replace(/\s/g, '').length < 30) {
    throw new Error('Resume text is empty or too short to parse. Please upload a text-based PDF, DOCX, or TXT resume.');
  }

  const result = await callDeepSeekJson(
    {
      settings,
      messages: [
        {
          role: 'system',
          content: [
            'You extract resumes into a strict JSON object for an open-source browser extension.',
            'Return JSON only. The top-level shape is {"profile": CandidateProfile}.',
            'Use empty arrays or omitted optional strings when data is not present.',
            'Always include target.roles and target.locations as arrays, even when empty.',
            'Each education item must include school. Each work item must include company, title, and highlights.',
            'Extract all concrete facts visible in the resume: name, email, phone, location, links, education, work, projects, skills, certificates, languages, and custom Q&A.',
            'Do not return an empty profile when the resume text contains candidate information.',
            'If a section is formatted as columns, bullets, tables, or bilingual text, preserve the facts and normalize them into the schema.',
            'Do not invent facts that are not in the resume.',
          ].join(' '),
        },
        {
          role: 'user',
          content: JSON.stringify({
            instruction: [
              'Parse this resume text into structured JSON.',
              'Keep bilingual Chinese/English content when present.',
              'The profile must contain every useful candidate fact found in the text.',
              'Use the exact resume text as the only source of truth.',
            ].join(' '),
            requiredJsonKeyword: 'json',
            outputShape: {
              profile: {
                basics: {
                  fullName: 'string?',
                  preferredName: 'string?',
                  email: 'string?',
                  phone: 'string?',
                  location: 'string?',
                  headline: 'string?',
                  summary: 'string?',
                },
                links: [{ label: 'string', url: 'string' }],
                target: { roles: ['string'], locations: ['string'], salaryExpectation: 'string?', workAuthorization: 'string?', availability: 'string?' },
                education: [{ school: 'string', degree: 'string?', major: 'string?', startDate: 'string?', endDate: 'string?', description: 'string?' }],
                work: [{ company: 'string', title: 'string', location: 'string?', startDate: 'string?', endDate: 'string?', current: 'boolean?', description: 'string?', highlights: ['string'] }],
                projects: [{ name: 'string', role: 'string?', url: 'string?', description: 'string?', highlights: ['string'] }],
                skills: ['string'],
                certificates: [{ name: 'string', issuer: 'string?', date: 'string?' }],
                languages: [{ name: 'string', level: 'string?' }],
                customAnswers: [{ question: 'string', answer: 'string' }],
              },
            },
            resumeTextCharCount: normalizedResumeText.length,
            resumeText: normalizedResumeText,
          }),
        },
      ],
    },
    (value) => deepSeekProfileResponseSchema.parse(value),
  );

  if (!hasUsefulProfileContent(result.profile)) {
    throw new Error('DeepSeek returned an empty resume profile. Please check that the uploaded resume text is readable, or try DOCX/TXT format.');
  }

  return result.profile;
}

function hasUsefulProfileContent(profile: CandidateProfile): boolean {
  const basicsValues = Object.values(profile.basics).filter(Boolean);
  return Boolean(
    basicsValues.length
    || profile.links.length
    || profile.education.length
    || profile.work.length
    || profile.projects.length
    || profile.skills.length
    || profile.certificates.length
    || profile.languages.length
    || profile.customAnswers.length
  );
}

export async function generateFillPlan(
  settings: ExtensionSettings,
  profile: CandidateProfile,
  snapshot: FormSnapshot,
  jobContext?: JobContext,
  memoryMatches: MemoryMatch[] = [],
): Promise<FillPlan> {
  const mappingContext = buildMappingContext(snapshot, profile, jobContext, memoryMatches);
  const result = await callDeepSeekJson(
    {
      settings,
      messages: [
        {
          role: 'system',
          content: [
            'You generate safe autofill plans for job application forms.',
            'Return JSON only. The top-level shape is {"fillPlan": FillPlan}.',
            'Your primary job is field mapping accuracy. Map every value to the exact fieldId from the provided form snapshot.',
            'Do not map a value unless the field label/name/placeholder/aria/nearby text clearly supports that semantic.',
            'Never return null. If a field should be left empty, omit the item or use an empty string with needsReview true.',
            'Prefer high-confidence deterministic mappings for common fields: name, email, phone, location, website, LinkedIn, GitHub, company, title, dates, school, degree, skills, work authorization, years of experience.',
            'For years-of-experience fields, use candidateFacts.derived.yearsOfExperience when available and choose the smallest option range that contains or exceeds that number.',
            'For select/radio/checkbox/combobox fields, inspect the options array carefully. The returned value must exactly equal an option.value. If option.value is empty, use the visible option.label exactly.',
            'Never invent option values. If no option clearly matches the candidate or job context, omit the item or set an empty string with needsReview true and explain.',
            'For custom combobox fields, still treat them as select fields and choose only from the provided options when options exist.',
            'For open-ended questions, answer from candidate facts and jobContext; keep answers concise, truthful, and role-specific.',
            'For salary, legal, visa/work authorization, demographic, sponsorship, disability, veteran, gender, race, age, and consent questions, set needsReview true.',
            'Never include submit-button actions. Never claim a file upload was completed.',
            'For file inputs, set needsReview true and explain that the user must upload manually.',
            'Use source paths like basics.email, work[0].title, education[0].school, links[github], target.workAuthorization, customAnswers[n].',
          ].join(' '),
        },
        {
          role: 'user',
          content: JSON.stringify({
            instruction: [
              'Create a fill plan for this current page using the candidate profile.',
              'The response must be json.',
              'Each item must use the exact fieldId and selector from formSnapshot.fields.',
              'Prefer high-confidence semanticHints and localRuleMatches when they agree with the field text.',
              'Do not create items for fields that should remain blank or cannot be mapped safely.',
              'For any field with options, return a value from mappingContext.fieldCards[n].options exactly. Do not translate, summarize, or paraphrase option values.',
              'Set confidence >= 0.85 only for obvious mappings, 0.55-0.84 for plausible mappings, and needsReview true for anything uncertain.',
            ].join(' '),
            outputShape: 'Return {"fillPlan": {"url": string, "generatedAt": ISO string, "items": FillPlanItem[], "warnings": string[]}}. FillPlanItem must include fieldId, selector, kind, value, confidence, source, needsReview, and optional label/reason.',
            candidateProfile: profile,
            jobContext,
            mappingContext,
            formSnapshot: snapshot,
          }),
        },
      ],
    },
    (value) => deepSeekFillResponseSchema.parse(value),
  );

  const aiPlan: FillPlan = {
    ...result.fillPlan,
    url: snapshot.url,
    generatedAt: result.fillPlan.generatedAt || new Date().toISOString(),
    items: postProcessFillPlanItems(result.fillPlan.items, snapshot, profile).filter((item) => item.kind !== 'file'),
    warnings: [
      ...result.fillPlan.warnings,
      ...result.fillPlan.items
        .filter((item) => item.kind === 'file')
        .map((item) => `${item.label || item.selector}: please upload the resume file manually.`),
    ],
  };
  return applyLocalRulesToFillPlan(aiPlan, snapshot, profile, jobContext);
}

function postProcessFillPlanItems(items: FillPlan['items'], snapshot: FormSnapshot, profile: CandidateProfile): FillPlan['items'] {
  const byFieldId = new Map<string, FillPlan['items'][number]>();

  for (const item of items) {
    const field = snapshot.fields.find((candidate) => candidate.id === item.fieldId);
    if (!field) continue;
    const bestHint = field.semanticHints?.[0];
    const canonicalItem: FillPlan['items'][number] = {
      ...item,
      selector: field.selector,
      kind: field.kind,
      label: fieldDisplayLabel(field) || readableModelLabel(item.label),
      source: bestHint && bestHint.confidence >= 0.86 ? bestHint.semantic : item.source,
      confidence: bestHint && bestHint.confidence >= 0.9 ? Math.max(item.confidence, bestHint.confidence) : item.confidence,
    };
    const yearsValue = resolveYearsExperienceOption(field, profile);
    const processed = yearsValue
      ? {
        ...canonicalItem,
        value: yearsValue,
        source: 'derived.yearsOfExperience',
        confidence: Math.max(canonicalItem.confidence, 0.92),
        needsReview: canonicalItem.needsReview,
      }
      : normalizeOptionPlanItem(canonicalItem, field);

    const existing = byFieldId.get(field.id);
    if (!existing || processed.confidence > existing.confidence) {
      byFieldId.set(field.id, processed);
    }
  }

  return [...byFieldId.values()];
}

function fieldDisplayLabel(field: FormFieldSnapshot): string | undefined {
  return [
    field.label,
    field.ariaLabel,
    field.placeholder,
    humanizeFieldName(field.name),
    conciseNearbyText(field.nearbyText),
  ].find(Boolean);
}

function readableModelLabel(label?: string): string | undefined {
  if (!label || /[>#:[\]]|nth-of-type|^\./.test(label)) return undefined;
  return label;
}

function humanizeFieldName(name?: string): string | undefined {
  if (!name) return undefined;
  return name
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim();
}

function conciseNearbyText(text?: string): string | undefined {
  if (!text) return undefined;
  const first = text.split(/[|｜]/)[0]?.trim() || text.trim();
  return first.length > 80 ? `${first.slice(0, 80)}...` : first;
}

function normalizeOptionPlanItem(item: FillPlan['items'][number], field: FormFieldSnapshot): FillPlan['items'][number] {
  if (field.options.length === 0 || !['select', 'radio', 'checkbox'].includes(field.kind)) return item;
  const values = Array.isArray(item.value) ? item.value : [String(item.value)];
  const normalized = values
    .map((value) => matchOptionValue(field, value))
    .filter((value): value is string => Boolean(value));

  if (normalized.length > 0) {
    return {
      ...item,
      value: Array.isArray(item.value) ? normalized : normalized[0] || '',
      confidence: Math.min(1, item.confidence + 0.04),
    };
  }

  return {
    ...item,
    value: Array.isArray(item.value) ? [] : '',
    confidence: Math.min(item.confidence, 0.5),
    needsReview: true,
    reason: item.reason || 'No provided option clearly matched the generated value.',
  };
}

function matchOptionValue(field: FormFieldSnapshot, value: string): string | undefined {
  const exact = field.options.find((option) => option.value === value || option.label === value);
  if (exact) return exact.value || exact.label;
  const target = normalizeOptionText(value);
  const fuzzy = field.options.find((option) => {
    const label = normalizeOptionText(option.label);
    const optionValue = normalizeOptionText(option.value);
    return target === label
      || target === optionValue
      || label.includes(target)
      || target.includes(label)
      || optionValue.includes(target)
      || target.includes(optionValue);
  });
  return fuzzy ? fuzzy.value || fuzzy.label : undefined;
}

function normalizeOptionText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[._\-:：/\\|()[\]{}'"“”‘’,，。]/g, '');
}

function resolveYearsExperienceOption(field: FormFieldSnapshot, profile: CandidateProfile): string | undefined {
  if (field.options.length === 0) return undefined;
  const text = [
    field.label,
    field.ariaLabel,
    field.placeholder,
    field.name,
    field.nearbyText,
  ].filter(Boolean).join(' ').toLowerCase();
  if (!/(year|experience|经验|年限)/.test(text)) return undefined;

  const years = inferYearsOfExperience(profile);
  if (typeof years !== 'number') return undefined;
  const plusOption = field.options.find((candidate) => optionIsAtLeastYears(candidate.label, candidate.value, years));
  if (plusOption) return plusOption.value;
  const option = field.options.find((candidate) => optionRangeContainsYears(candidate.label, candidate.value, years));
  return option?.value;
}

function optionIsAtLeastYears(label: string, value: string, years: number): boolean {
  const text = `${label} ${value}`.toLowerCase();
  const atLeast = text.match(/(\d+(?:\.\d+)?)\s*(?:\+|plus|or more|以上)/);
  if (atLeast?.[1]) return years >= Number(atLeast[1]);
  if (/五年以上/.test(text)) return years >= 5;
  return false;
}

function optionRangeContainsYears(label: string, value: string, years: number): boolean {
  const text = `${label} ${value}`.toLowerCase();
  const range = text.match(/(\d+(?:\.\d+)?)\s*[-~–]\s*(\d+(?:\.\d+)?)/);
  if (range?.[1] && range[2]) {
    const min = Number(range[1]);
    const max = Number(range[2]);
    return years >= min && years <= max;
  }
  return false;
}

function buildMappingContext(snapshot: FormSnapshot, profile: CandidateProfile, jobContext?: JobContext, memoryMatches: MemoryMatch[] = []) {
  const localRuleMatches = buildLocalRuleMatches(snapshot, profile, jobContext);
  const localRulesByField = new Map(localRuleMatches.map((match) => [match.fieldId, match]));
  const memoryMatchesByField = new Map(memoryMatches.map((match) => [match.fieldId, match]));
  return {
    page: {
      url: snapshot.url,
      title: snapshot.title,
      domain: safeDomain(snapshot.url),
      jobTitle: jobContext?.jobTitle,
      companyName: jobContext?.companyName,
    },
    candidateFacts: buildCandidateFacts(profile),
    fieldCards: snapshot.fields.map((field) => fieldToMappingCard(field, localRulesByField.get(field.id), memoryMatchesByField.get(field.id))),
    localRuleMatches,
    memoryMatches: memoryMatches.map((match) => ({
      fieldId: match.fieldId,
      semantic: match.fieldSemantic,
      value: match.memory.value,
      confidence: match.memory.confidence,
      scope: match.matchScope,
      fieldLabel: match.memory.fieldLabel,
    })),
    mappingRules: [
      'Use fieldId as the stable primary key; selector is only for execution.',
      'Use label first, then ariaLabel, placeholder, name, inputType, nearbyText.',
      'Prefer localRuleMatches for high-confidence structured resume facts. They were created by deterministic semantic rules before the AI call.',
      'Exact-job memory matches are strong user corrections. Same-domain memory matches are only low-confidence suggestions and must be marked needsReview.',
      'Never put email into phone/url fields, phone into email fields, or portfolio URL into LinkedIn/GitHub unless the link label matches.',
      'For select, combobox, grouped radio, and checkbox fields, inspect options and return option.value exactly. If options exist, the final value must be present in options.',
      'For current employer/title/date fields, prefer the most recent work item; for education fields, prefer the most relevant or latest education item.',
      'For repeated experience fields, map one field to one fact and keep source specific.',
    ],
  };
}

function buildCandidateFacts(profile: CandidateProfile) {
  return {
    basics: profile.basics,
    links: profile.links.map((link) => `${link.label}: ${link.url}`),
    target: profile.target,
    latestWork: profile.work[0],
    workTitles: profile.work.map((work) => `${work.title} @ ${work.company}`),
    latestEducation: profile.education[0],
    skills: profile.skills.slice(0, 40),
    languages: profile.languages,
    customAnswers: profile.customAnswers,
    derived: {
      yearsOfExperience: inferYearsOfExperience(profile),
      primaryRole: profile.target.roles[0] || profile.work[0]?.title || profile.basics.headline,
      preferredLocation: profile.target.locations[0] || profile.basics.location,
    },
  };
}

function fieldToMappingCard(
  field: FormFieldSnapshot,
  localRule?: ReturnType<typeof buildLocalRuleMatches>[number],
  memoryMatch?: MemoryMatch,
) {
  const semanticText = [
    field.label,
    field.ariaLabel,
    field.placeholder,
    field.name,
    field.inputType,
    field.nearbyText,
  ].filter(Boolean).join(' | ');

  return {
    fieldId: field.id,
    selector: field.selector,
    kind: field.kind,
    required: field.required,
    disabled: field.disabled,
    readonly: field.readonly,
    semanticText,
    label: field.label,
    name: field.name,
    placeholder: field.placeholder,
    ariaLabel: field.ariaLabel,
    nearbyText: field.nearbyText,
    options: field.options,
    currentValue: field.currentValue,
    likelySemantics: inferLikelySemantics(field),
    semanticHints: field.semanticHints || [],
    localRuleMatches: localRule ? [{
      semantic: localRule.semantic,
      value: localRule.value,
      confidence: localRule.confidence,
      source: localRule.source,
      needsReview: localRule.needsReview,
      reason: localRule.reason,
    }] : [],
    memoryMatch: memoryMatch ? {
      semantic: memoryMatch.fieldSemantic,
      value: memoryMatch.memory.value,
      confidence: memoryMatch.memory.confidence,
      scope: memoryMatch.matchScope,
      fieldLabel: memoryMatch.memory.fieldLabel,
    } : undefined,
    optionHints: buildOptionHints(field),
  };
}

function buildOptionHints(field: FormFieldSnapshot): string[] {
  if (field.options.length === 0) return [];
  const text = [
    field.label,
    field.ariaLabel,
    field.placeholder,
    field.name,
    field.nearbyText,
  ].filter(Boolean).join(' ').toLowerCase();

  if (/(year|experience|经验|年限)/.test(text)) {
    return field.options.map((option) => `${option.value}: ${option.label} (choose by candidateFacts.derived.yearsOfExperience)`);
  }
  if (/(authorization|authorized|visa|sponsor|work permit|工签|签证|工作许可|赞助)/.test(text)) {
    return field.options.map((option) => `${option.value}: ${option.label} (choose by target.workAuthorization)`);
  }
  return field.options.map((option) => `${option.value}: ${option.label}`);
}

function inferYearsOfExperience(profile: CandidateProfile): number | undefined {
  const text = [
    profile.basics.summary,
    profile.basics.headline,
    ...profile.work.map((work) => `${work.description || ''} ${work.highlights.join(' ')}`),
  ].join(' ');
  const explicit = text.match(/(\d+(?:\.\d+)?)\+?\s*(?:years?|年)/i);
  if (explicit?.[1]) return Number(explicit[1]);

  const years = profile.work.flatMap((work) => [parseYear(work.startDate), parseYear(work.endDate)]);
  const validYears = years.filter((year): year is number => typeof year === 'number');
  if (validYears.length < 2) return undefined;
  const min = Math.min(...validYears);
  const max = Math.max(...validYears, new Date().getFullYear());
  return Math.max(0, max - min);
}

function parseYear(value?: string): number | undefined {
  if (!value) return undefined;
  if (/present|current|now|至今|现在/i.test(value)) return new Date().getFullYear();
  const match = value.match(/\b(19|20)\d{2}\b/);
  return match ? Number(match[0]) : undefined;
}

function inferLikelySemantics(field: FormFieldSnapshot): string[] {
  const text = [
    field.kind,
    field.label,
    field.ariaLabel,
    field.placeholder,
    field.name,
    field.inputType,
    field.nearbyText,
  ].filter(Boolean).join(' ').toLowerCase();
  const semantics: string[] = [];
  const add = (pattern: RegExp, semantic: string) => {
    if (pattern.test(text)) semantics.push(semantic);
  };

  add(/(full.?name|姓名|名字|name)/, 'basics.fullName');
  add(/(email|e-mail|邮箱|邮件)/, 'basics.email');
  add(/(phone|mobile|tel|手机号|电话)/, 'basics.phone');
  add(/(location|city|address|所在地|城市|地址)/, 'basics.location');
  add(/(linkedin|领英)/, 'links.linkedin');
  add(/(github|git hub)/, 'links.github');
  add(/(portfolio|website|homepage|个人网站|作品)/, 'links.portfolio');
  add(/(company|employer|公司|雇主)/, 'work.company');
  add(/(title|position|job title|职位|岗位)/, 'work.title');
  add(/(school|university|college|学校|大学)/, 'education.school');
  add(/(degree|学历|学位)/, 'education.degree');
  add(/(major|专业)/, 'education.major');
  add(/(skill|技能|技术栈)/, 'skills');
  add(/(salary|compensation|薪资|期望薪资)/, 'target.salaryExpectation');
  add(/(authorization|authorized|visa|sponsor|work permit|工签|签证|工作许可|赞助)/, 'target.workAuthorization');
  add(/(available|availability|start date|入职|到岗)/, 'target.availability');
  add(/(why|motivation|interest|为什么|原因|动机)/, 'roleSpecificAnswer');
  add(/(resume|cv|简历|附件)/, 'manualFileUpload');

  return [...new Set(semantics)];
}

function safeDomain(url: string): string | undefined {
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
}

export async function optimizeResumeVariant(
  settings: ExtensionSettings,
  profile: CandidateProfile,
  jobContext: JobContext,
): Promise<{ variantName?: string; profile: CandidateProfile; notes: string[] }> {
  const result = await callDeepSeekJson(
    {
      settings,
      messages: [
        {
          role: 'system',
          content: [
            'You tailor a resume profile for one specific job application.',
            'Return JSON only with {"variantName": string, "profile": CandidateProfile, "notes": string[]}.',
            'Keep facts truthful. Do not invent companies, degrees, dates, certificates, or skills.',
            'You may rewrite summaries, reorder skills, emphasize relevant experience, and add customAnswers from existing facts.',
            'Preserve the original resume structure and bilingual Chinese/English content when helpful.',
          ].join(' '),
        },
        {
          role: 'user',
          content: JSON.stringify({
            instruction: 'Create a job-specific resume variant from this candidate profile and job context. The response must be json.',
            outputShape: 'Return {"variantName": string, "profile": CandidateProfile, "notes": string[]}.',
            candidateProfile: profile,
            jobContext,
          }),
        },
      ],
    },
    (value) => deepSeekOptimizedResumeResponseSchema.parse(value),
  );

  return {
    variantName: result.variantName,
    profile: result.profile,
    notes: result.notes || [],
  };
}
