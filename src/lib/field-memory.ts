import { fieldMemoryExportSchema, fieldMemorySchema } from '../schemas';
import type { FieldMappingData, FieldMappingRow, FieldMemory, FieldMemoryExport, FillPlan, FormFieldSnapshot, FormSnapshot, JobContext, MemoryMatch } from '../types';

export const FIELD_MEMORY_SCHEMA_VERSION = 1;

export function buildJobContextKey(jobContext: JobContext): string {
  return [
    jobContext.domain,
    jobContext.companyName || '',
    jobContext.jobTitle || '',
  ].map((part) => part.trim().toLowerCase()).join('|');
}

export function normalizeFieldMemories(value: unknown): FieldMemory[] {
  const parsed = fieldMemorySchema.array().safeParse(value);
  if (!parsed.success) return [];
  return parsed.data.map((memory) => ({
    ...memory,
    updatedAt: memory.updatedAt || memory.lastUsedAt,
    disabled: Boolean(memory.disabled),
  }));
}

export function createFieldMemoryExport(memories: FieldMemory[], exportedAt = new Date().toISOString()): FieldMemoryExport {
  return {
    schemaVersion: FIELD_MEMORY_SCHEMA_VERSION,
    exportedAt,
    memories: normalizeFieldMemories(memories),
  };
}

export function parseFieldMemoryImport(payload: unknown): FieldMemoryExport {
  const value = typeof payload === 'string' ? JSON.parse(payload) : payload;
  if (Array.isArray(value)) {
    return createFieldMemoryExport(value);
  }
  const parsed = fieldMemoryExportSchema.parse(value);
  return {
    ...parsed,
    memories: normalizeFieldMemories(parsed.memories),
  };
}

export function mergeFieldMemoryTables(existing: FieldMemory[], incoming: FieldMemory[], mode: 'merge' | 'replace' = 'merge'): FieldMemory[] {
  const normalizedIncoming = normalizeFieldMemories(incoming);
  if (mode === 'replace') return normalizedIncoming;

  const next = normalizeFieldMemories(existing);
  for (const memory of normalizedIncoming) {
    const index = next.findIndex((candidate) => memoryKey(candidate) === memoryKey(memory));
    if (index >= 0) next[index] = memory;
    else next.push(memory);
  }
  return next;
}

export function buildFieldMappingData(input: {
  snapshot?: FormSnapshot;
  plan?: FillPlan;
  jobContext?: JobContext;
  memories: FieldMemory[];
}): FieldMappingData {
  const memories = normalizeFieldMemories(input.memories);
  const matches = input.snapshot && input.jobContext
    ? findMemoryMatchesForFields(input.snapshot.fields, memories, input.jobContext)
    : [];

  const rows: FieldMappingRow[] = (input.snapshot?.fields || []).map((field) => {
    const item = input.plan?.items.find((candidate) => candidate.fieldId === field.id || candidate.selector === field.selector);
    const match = matches.find((candidate) => candidate.fieldId === field.id);
    return {
      fieldId: field.id,
      fieldLabel: fieldDisplayLabel(field) || field.id,
      kind: field.kind,
      selector: field.selector,
      currentValue: field.currentValue,
      planValue: item?.value,
      confidence: item?.confidence,
      source: item?.source,
      needsReview: item?.needsReview,
      memory: match?.memory,
    };
  });

  return {
    rows,
    memories,
    exportJson: createFieldMemoryExport(memories),
  };
}

export function upsertPlanMemories(input: {
  existing: FieldMemory[];
  plan: FillPlan;
  snapshot?: FormSnapshot;
  jobContext: JobContext;
  now?: string;
  createId?: () => string;
}): FieldMemory[] {
  const now = input.now || new Date().toISOString();
  const createId = input.createId || (() => crypto.randomUUID());
  const jobContextKey = buildJobContextKey(input.jobContext);
  const next = normalizeFieldMemories(input.existing);

  for (const item of input.plan.items) {
    const field = input.snapshot?.fields.find((candidate) => candidate.id === item.fieldId || candidate.selector === item.selector);
    const fieldSemantic = semanticKeyFromText(field?.semanticHints?.[0]?.semantic || item.source || item.label || field?.label || item.fieldId);
    const existingIndex = next.findIndex((memory) => (
      memory.domain === input.jobContext.domain
      && memory.jobContextKey === jobContextKey
      && memory.fieldSemantic === fieldSemantic
    ));
    const existingMemory = existingIndex >= 0 ? next[existingIndex] : undefined;
    const memory: FieldMemory = {
      id: existingMemory?.id || createId(),
      domain: input.jobContext.domain,
      jobContextKey,
      fieldSemantic,
      value: item.value,
      confidence: Math.max(item.confidence, existingMemory?.confidence || 0),
      lastUsedAt: now,
      usageCount: existingMemory ? existingMemory.usageCount + 1 : 1,
      fieldLabel: fieldDisplayLabel(field) || item.label,
      fieldKind: field?.kind || item.kind,
      selectorHint: field?.selector || item.selector,
      source: item.source,
      jobContext: input.jobContext,
      updatedAt: now,
      disabled: existingMemory?.disabled || false,
    };
    if (existingIndex >= 0) next[existingIndex] = memory;
    else next.push(memory);
  }

  return next;
}

export function findMemoryMatchesForFields(fields: FormFieldSnapshot[], memories: FieldMemory[], jobContext: JobContext): MemoryMatch[] {
  const normalized = normalizeFieldMemories(memories).filter((memory) => !memory.disabled);
  const jobContextKey = buildJobContextKey(jobContext);
  return fields.flatMap<MemoryMatch>((field) => {
    const candidates = fieldSemanticCandidates(field);
    const exact = normalized.find((item) => (
      item.domain === jobContext.domain
      && item.jobContextKey === jobContextKey
      && candidates.includes(item.fieldSemantic)
    ));
    if (exact) return [{ fieldId: field.id, fieldSemantic: exact.fieldSemantic, memory: exact, matchScope: 'exactJob' }];

    const memory = normalized.find((item) => (
      item.domain === jobContext.domain
      && candidates.includes(item.fieldSemantic)
    ));
    if (!memory) return [];
    return [{
      fieldId: field.id,
      fieldSemantic: memory.fieldSemantic,
      memory: {
        ...memory,
        confidence: Math.min(memory.confidence, 0.62),
      },
      matchScope: 'sameDomain',
    }];
  });
}

export function semanticKeyFromText(value: string): string {
  return value
    .toLowerCase()
    .replace(/memory:/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'unknown';
}

export function fieldSemanticCandidates(field: FormFieldSnapshot): string[] {
  return [
    ...(field.semanticHints || []).map((hint) => hint.semantic),
    field.label,
    field.name,
    field.placeholder,
    field.ariaLabel,
    field.nearbyText,
    field.inputType,
  ].filter(Boolean).map((value) => semanticKeyFromText(value as string));
}

function memoryKey(memory: FieldMemory): string {
  return [memory.domain, memory.jobContextKey, memory.fieldSemantic].join('|');
}

function fieldDisplayLabel(field?: FormFieldSnapshot): string | undefined {
  if (!field) return undefined;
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
