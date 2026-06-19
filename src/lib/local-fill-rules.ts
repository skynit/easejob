import type {
  CandidateProfile,
  FillPlan,
  FillPlanItem,
  FormFieldSnapshot,
  FormSnapshot,
  JobContext,
  LocalRuleMatch,
} from '../types';

type CandidateValue = {
  value: string | boolean | string[];
  source: string;
  needsReview?: boolean;
};

export function buildLocalRuleMatches(
  snapshot: FormSnapshot,
  profile: CandidateProfile,
  jobContext?: JobContext,
): LocalRuleMatch[] {
  const matches = snapshot.fields
    .flatMap((field) => buildFieldRuleMatches(field, profile, jobContext))
    .sort((a, b) => b.confidence - a.confidence);

  const byField = new Map<string, LocalRuleMatch>();
  for (const match of matches) {
    const existing = byField.get(match.fieldId);
    if (!existing || match.confidence > existing.confidence) byField.set(match.fieldId, match);
  }
  return [...byField.values()];
}

export function applyLocalRulesToFillPlan(
  plan: FillPlan,
  snapshot: FormSnapshot,
  profile: CandidateProfile,
  jobContext?: JobContext,
): FillPlan {
  const localRules = buildLocalRuleMatches(snapshot, profile, jobContext);
  if (localRules.length === 0) return plan;

  const byFieldId = new Map(plan.items.map((item) => [item.fieldId, item]));

  for (const rule of localRules) {
    const field = snapshot.fields.find((candidate) => candidate.id === rule.fieldId);
    if (!field) continue;

    const item = localRuleToFillPlanItem(rule);
    const existing = byFieldId.get(rule.fieldId);
    if (!existing || shouldPreferLocalRule(item, existing, field)) {
      byFieldId.set(rule.fieldId, item);
    }
  }

  return {
    ...plan,
    items: [...byFieldId.values()],
  };
}

export function localRuleToFillPlanItem(rule: LocalRuleMatch): FillPlanItem {
  return {
    fieldId: rule.fieldId,
    selector: rule.selector,
    label: rule.label,
    kind: rule.kind,
    value: rule.value,
    confidence: rule.confidence,
    source: rule.source,
    needsReview: rule.needsReview,
    reason: rule.reason,
  };
}

export function matchOptionValue(field: FormFieldSnapshot, value: string): string | undefined {
  const aliases = optionAliases(value);
  const candidates = [value, ...aliases];
  const exact = field.options.find((option) => candidates.some((candidate) => (
    option.value === candidate || option.label === candidate
  )));
  if (exact) return exact.value || exact.label;

  for (const candidate of candidates) {
    const target = normalizeOptionText(candidate);
    const fuzzy = field.options.find((option) => {
      const label = normalizeOptionText(option.label);
      const optionValue = normalizeOptionText(option.value);
      return Boolean(target) && (
        target === label
        || target === optionValue
        || label.includes(target)
        || target.includes(label)
        || optionValue.includes(target)
        || target.includes(optionValue)
      );
    });
    if (fuzzy) return fuzzy.value || fuzzy.label;
  }

  return undefined;
}

function buildFieldRuleMatches(
  field: FormFieldSnapshot,
  profile: CandidateProfile,
  jobContext?: JobContext,
): LocalRuleMatch[] {
  return (field.semanticHints || []).flatMap((hint) => {
    const candidate = candidateValueForSemantic(hint.semantic, field, profile, jobContext);
    if (!candidate) return [];

    const resolved = resolveFieldValue(field, candidate.value);
    if (resolved === undefined || resolved === '') return [];

    const confidence = scoreLocalRule(field, hint.confidence, candidate.needsReview);
    return [{
      fieldId: field.id,
      selector: field.selector,
      label: displayLabel(field),
      kind: field.kind,
      semantic: hint.semantic,
      value: resolved,
      confidence,
      source: candidate.source,
      needsReview: Boolean(candidate.needsReview || confidence < 0.88 || isSensitiveSemantic(hint.semantic)),
      reason: `Local semantic rule matched ${hint.semantic}.`,
    }];
  });
}

function candidateValueForSemantic(
  semantic: string,
  field: FormFieldSnapshot,
  profile: CandidateProfile,
  jobContext?: JobContext,
): CandidateValue | undefined {
  const latestWork = profile.work[0];
  const latestEducation = profile.education[0];
  const firstProject = profile.projects[0];
  const github = linkByPattern(profile, /github/i);
  const linkedin = linkByPattern(profile, /linkedin|领英/i);
  const portfolio = linkByPattern(profile, /portfolio|website|homepage|个人网站|作品/i);

  switch (semantic) {
    case 'basics.fullName':
      return stringCandidate(profile.basics.fullName, 'basics.fullName');
    case 'basics.email':
      return stringCandidate(profile.basics.email, 'basics.email');
    case 'basics.phone':
      return stringCandidate(profile.basics.phone, 'basics.phone');
    case 'basics.location':
      return stringCandidate(profile.basics.location, 'basics.location');
    case 'target.locations':
      return arrayCandidate(profile.target.locations.length ? profile.target.locations : compact([profile.basics.location]), 'target.locations');
    case 'target.roles':
      return arrayCandidate(profile.target.roles.length ? profile.target.roles : compact([jobContext?.jobTitle, latestWork?.title]), 'target.roles');
    case 'target.salaryExpectation':
      return stringCandidate(profile.target.salaryExpectation, 'target.salaryExpectation', true);
    case 'target.availability':
      return stringCandidate(profile.target.availability, 'target.availability', true);
    case 'target.workAuthorization':
      return stringCandidate(profile.target.workAuthorization, 'target.workAuthorization', true);
    case 'education.school':
      return stringCandidate(latestEducation?.school, 'education[0].school');
    case 'education.degree':
      return stringCandidate(latestEducation?.degree, 'education[0].degree');
    case 'education.major':
      return stringCandidate(latestEducation?.major, 'education[0].major');
    case 'education.startDate':
      return dateCandidate(latestEducation?.startDate, field, 'education[0].startDate');
    case 'education.endDate':
      return dateCandidate(latestEducation?.endDate, field, 'education[0].endDate');
    case 'work.company':
      return stringCandidate(latestWork?.company, 'work[0].company');
    case 'work.title':
      return stringCandidate(latestWork?.title, 'work[0].title');
    case 'work.startDate':
      return dateCandidate(latestWork?.startDate, field, 'work[0].startDate');
    case 'work.endDate':
      return dateCandidate(latestWork?.endDate, field, 'work[0].endDate');
    case 'work.current':
      return booleanCandidate(isCurrent(latestWork?.current, latestWork?.endDate), 'work[0].current', !latestWork?.current);
    case 'work.description':
      return stringCandidate(compact([latestWork?.description, latestWork?.highlights.join('\n')]).join('\n'), 'work[0].highlights', true);
    case 'projects.name':
      return stringCandidate(firstProject?.name, 'projects[0].name');
    case 'projects.description':
      return stringCandidate(compact([firstProject?.description, firstProject?.highlights.join('\n')]).join('\n'), 'projects[0].highlights', true);
    case 'skills':
      return arrayCandidate(profile.skills.slice(0, 40), 'skills');
    case 'links.github':
      return stringCandidate(github?.url, 'links[github]');
    case 'links.linkedin':
      return stringCandidate(linkedin?.url, 'links[linkedin]');
    case 'links.portfolio':
      return stringCandidate(portfolio?.url, 'links[portfolio]');
    default:
      return undefined;
  }
}

function resolveFieldValue(field: FormFieldSnapshot, value: string | boolean | string[]): string | boolean | string[] | undefined {
  if (field.kind === 'file') return undefined;
  if (field.kind === 'checkbox' && typeof value === 'boolean') return value;

  const values = Array.isArray(value) ? value : [String(value)];
  const nonEmptyValues = values.map((item) => item.trim()).filter(Boolean);
  if (nonEmptyValues.length === 0) return undefined;

  if (field.options.length > 0) {
    const optionValues = nonEmptyValues
      .map((item) => matchOptionValue(field, item))
      .filter((item): item is string => Boolean(item));
    if (optionValues.length === 0) return undefined;
    return field.kind === 'checkbox' ? unique(optionValues) : optionValues[0];
  }

  if (field.kind === 'textarea' || field.kind === 'contenteditable') return nonEmptyValues.join('\n');
  return nonEmptyValues[0];
}

function dateCandidate(value: string | undefined, field: FormFieldSnapshot, source: string): CandidateValue | undefined {
  const formatted = formatDateForField(value, field);
  return stringCandidate(formatted, source);
}

function formatDateForField(value: string | undefined, field: FormFieldSnapshot): string | undefined {
  if (!value) return undefined;
  if (/present|current|now|至今|现在/i.test(value)) return undefined;

  const parts = parseDateParts(value);
  const text = fieldText(field);
  if (/年|year|yyyy/i.test(text)) return parts.year;
  if (/月|month|mm/i.test(text)) return parts.month;
  if (field.inputType === 'month' && parts.year && parts.month) return `${parts.year}-${parts.month}`;
  if (field.inputType === 'date' && parts.year && parts.month) return `${parts.year}-${parts.month}-${parts.day || '01'}`;
  return value;
}

function parseDateParts(value: string): { year?: string; month?: string; day?: string } {
  const year = value.match(/\b(19|20)\d{2}\b/)?.[0];
  const afterYear = year ? value.slice(value.indexOf(year) + year.length) : value;
  const monthMatch = afterYear.match(/(?:^|[^\d])([01]?\d)(?:月|[^\d]|$)/);
  const monthNumber = monthMatch?.[1] ? Number(monthMatch[1]) : undefined;
  const month = monthNumber && monthNumber >= 1 && monthNumber <= 12 ? String(monthNumber).padStart(2, '0') : undefined;
  const dayMatch = afterYear.match(/(?:^|[^\d])([0-3]?\d)(?:日|[^\d]|$)/g)?.at(1);
  const dayNumber = dayMatch?.match(/\d+/)?.[0] ? Number(dayMatch.match(/\d+/)?.[0]) : undefined;
  const day = dayNumber && dayNumber >= 1 && dayNumber <= 31 ? String(dayNumber).padStart(2, '0') : undefined;
  return { year, month, day };
}

function shouldPreferLocalRule(local: FillPlanItem, existing: FillPlanItem, field: FormFieldSnapshot): boolean {
  if (local.value === '' || (Array.isArray(local.value) && local.value.length === 0)) return false;
  if (field.options.length > 0 && !local.needsReview) return true;
  if (String(existing.value || '').trim() === '') return true;
  if (local.confidence >= 0.92 && (existing.confidence < 0.92 || existing.needsReview)) return true;
  return false;
}

function scoreLocalRule(field: FormFieldSnapshot, hintConfidence: number, needsReview?: boolean): number {
  let score = hintConfidence;
  if (field.label || field.ariaLabel || field.placeholder) score += 0.05;
  if (field.options.length > 0) score += 0.03;
  if (needsReview) score -= 0.08;
  return Math.max(0.5, Math.min(0.96, score));
}

function isSensitiveSemantic(semantic: string): boolean {
  return /salary|authorization|visa|sponsor|availability/i.test(semantic);
}

function fieldText(field: FormFieldSnapshot): string {
  return [
    field.label,
    field.ariaLabel,
    field.placeholder,
    field.name,
    field.inputType,
    field.nearbyText,
    field.adapterMeta?.componentType,
    field.adapterMeta?.groupLabel,
  ].filter(Boolean).join(' ');
}

function displayLabel(field: FormFieldSnapshot): string | undefined {
  return [
    field.label,
    field.ariaLabel,
    field.placeholder,
    humanizeFieldName(field.name),
    conciseNearbyText(field.nearbyText),
  ].find(Boolean);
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

function linkByPattern(profile: CandidateProfile, pattern: RegExp): { label: string; url: string } | undefined {
  return profile.links.find((link) => pattern.test(`${link.label} ${link.url}`));
}

function stringCandidate(value: string | undefined, source: string, needsReview = false): CandidateValue | undefined {
  const trimmed = value?.trim();
  return trimmed ? { value: trimmed, source, needsReview } : undefined;
}

function arrayCandidate(value: string[], source: string, needsReview = false): CandidateValue | undefined {
  const cleaned = value.map((item) => item.trim()).filter(Boolean);
  return cleaned.length ? { value: cleaned, source, needsReview } : undefined;
}

function booleanCandidate(value: boolean | undefined, source: string, needsReview = false): CandidateValue | undefined {
  return typeof value === 'boolean' ? { value, source, needsReview } : undefined;
}

function isCurrent(current?: boolean, endDate?: string): boolean | undefined {
  if (typeof current === 'boolean') return current;
  if (!endDate) return undefined;
  return /present|current|now|至今|现在/i.test(endDate);
}

function optionAliases(value: string): string[] {
  const normalized = normalizeOptionText(value);
  const aliases: Record<string, string[]> = {
    本科: ['学士', 'bachelor', 'bachelors', 'bachelor degree', 'undergraduate', 'bs', 'ba', 'bsc'],
    学士: ['本科', 'bachelor', 'bachelors', 'bachelor degree', 'undergraduate', 'bs', 'ba', 'bsc'],
    硕士: ['研究生', 'master', 'masters', 'master degree', 'graduate', 'ms', 'ma', 'msc'],
    研究生: ['硕士', 'master', 'masters', 'master degree', 'graduate', 'ms', 'ma', 'msc'],
    博士: ['doctor', 'doctoral', 'phd', 'ph.d'],
    专科: ['大专', 'associate', 'associate degree', 'college diploma'],
  };
  const direct = aliases[value] || aliases[normalized];
  if (direct) return direct;
  if (/bachelor|undergraduate/.test(normalized)) return ['本科', '学士'];
  if (/master|graduate/.test(normalized)) return ['硕士', '研究生'];
  if (/phd|doctor/.test(normalized)) return ['博士'];
  return [];
}

function normalizeOptionText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[._\-:：/\\|()[\]{}'"“”‘’,，。]/g, '');
}

function compact<T>(values: Array<T | undefined | null | false>): T[] {
  return values.filter(Boolean) as T[];
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
