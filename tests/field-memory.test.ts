import { describe, expect, it } from 'vitest';
import {
  buildFieldMappingData,
  buildJobContextKey,
  findMemoryMatchesForFields,
  mergeFieldMemoryTables,
  parseFieldMemoryImport,
  upsertPlanMemories,
} from '../src/lib/field-memory';
import type { FieldMemory, FillPlan, FormSnapshot, JobContext } from '../src/types';

const jobContext: JobContext = {
  domain: 'example.com',
  companyName: 'Acme',
  jobTitle: 'Backend Engineer',
  sourceUrl: 'https://example.com/jobs/1',
};

const snapshot: FormSnapshot = {
  url: 'https://example.com/jobs/1',
  title: 'Job',
  capturedAt: '2026-06-19T00:00:00.000Z',
  fields: [{
    id: 'field-1',
    selector: '#city',
    kind: 'text',
    label: '期望城市',
    required: false,
    disabled: false,
    readonly: false,
    options: [],
  }],
};

const plan: FillPlan = {
  url: snapshot.url,
  generatedAt: '2026-06-19T00:00:00.000Z',
  warnings: [],
  items: [{
    fieldId: 'field-1',
    selector: '#city',
    kind: 'text',
    label: '期望城市',
    value: '广州',
    confidence: 0.9,
    source: 'target.locations',
    needsReview: false,
  }],
};

describe('field memory', () => {
  it('keeps legacy memories readable through mapping export', () => {
    const legacy: FieldMemory = {
      id: 'legacy-1',
      domain: 'example.com',
      jobContextKey: buildJobContextKey(jobContext),
      fieldSemantic: '期望城市',
      value: '广州',
      confidence: 0.8,
      lastUsedAt: '2026-06-19T00:00:00.000Z',
      usageCount: 1,
    };

    const data = buildFieldMappingData({ snapshot, plan, jobContext, memories: [legacy] });

    const memory = data.memories[0];
    expect(memory).toBeDefined();
    expect(memory!.updatedAt).toBe(legacy.lastUsedAt);
    expect(data.exportJson.schemaVersion).toBe(1);
  });

  it('does not match disabled memories', () => {
    const memory: FieldMemory = {
      id: 'memory-1',
      domain: 'example.com',
      jobContextKey: buildJobContextKey(jobContext),
      fieldSemantic: '期望城市',
      value: '深圳',
      confidence: 0.9,
      lastUsedAt: '2026-06-19T00:00:00.000Z',
      usageCount: 1,
      disabled: true,
    };

    expect(findMemoryMatchesForFields(snapshot.fields, [memory], jobContext)).toEqual([]);
  });

  it('uses cross-job same-domain memory as low-confidence suggestion', () => {
    const memory: FieldMemory = {
      id: 'memory-1',
      domain: 'example.com',
      jobContextKey: 'example.com|other|frontend',
      fieldSemantic: 'target-locations',
      value: '深圳',
      confidence: 0.94,
      lastUsedAt: '2026-06-19T00:00:00.000Z',
      usageCount: 3,
    };
    const hintedSnapshot: FormSnapshot = {
      ...snapshot,
      fields: [{ ...snapshot.fields[0]!, semanticHints: [{ fieldId: 'field-1', semantic: 'target.locations', confidence: 0.9, reason: 'test' }] }],
    };

    const matches = findMemoryMatchesForFields(hintedSnapshot.fields, [memory], jobContext);

    expect(matches).toHaveLength(1);
    expect(matches[0]?.memory.confidence).toBe(0.62);
    expect(matches[0]?.matchScope).toBe('sameDomain');
  });

  it('marks same-job memory as exact match', () => {
    const memory: FieldMemory = {
      id: 'memory-1',
      domain: 'example.com',
      jobContextKey: buildJobContextKey(jobContext),
      fieldSemantic: 'target-locations',
      value: '深圳',
      confidence: 0.94,
      lastUsedAt: '2026-06-19T00:00:00.000Z',
      usageCount: 3,
    };
    const hintedSnapshot: FormSnapshot = {
      ...snapshot,
      fields: [{ ...snapshot.fields[0]!, semanticHints: [{ fieldId: 'field-1', semantic: 'target.locations', confidence: 0.9, reason: 'test' }] }],
    };

    const matches = findMemoryMatchesForFields(hintedSnapshot.fields, [memory], jobContext);

    expect(matches[0]?.matchScope).toBe('exactJob');
    expect(matches[0]?.memory.value).toBe('深圳');
  });

  it('upserts same semantic memory and increments usage count', () => {
    const existing = upsertPlanMemories({
      existing: [],
      plan,
      snapshot,
      jobContext,
      now: '2026-06-19T00:00:00.000Z',
      createId: () => 'memory-1',
    });
    const firstItem = plan.items[0];
    expect(firstItem).toBeDefined();
    const nextPlan: FillPlan = {
      ...plan,
      items: [{ ...firstItem!, value: '深圳', confidence: 0.95 }],
    };
    const next = upsertPlanMemories({
      existing,
      plan: nextPlan,
      snapshot,
      jobContext,
      now: '2026-06-20T00:00:00.000Z',
      createId: () => 'memory-2',
    });

    expect(next).toHaveLength(1);
    const memory = next[0];
    expect(memory).toBeDefined();
    expect(memory!.id).toBe('memory-1');
    expect(memory!.value).toBe('深圳');
    expect(memory!.usageCount).toBe(2);
    expect(memory!.fieldLabel).toBe('期望城市');
    expect(memory!.selectorHint).toBe('#city');
  });

  it('throws on invalid import and merge leaves existing data unchanged when parse fails', () => {
    const existing: FieldMemory[] = [{
      id: 'memory-1',
      domain: 'example.com',
      jobContextKey: buildJobContextKey(jobContext),
      fieldSemantic: '期望城市',
      value: '广州',
      confidence: 0.9,
      lastUsedAt: '2026-06-19T00:00:00.000Z',
      usageCount: 1,
    }];

    expect(() => parseFieldMemoryImport({ schemaVersion: 2, memories: [] })).toThrow();
    expect(mergeFieldMemoryTables(existing, [], 'merge')).toEqual(existing.map((memory) => ({
      ...memory,
      updatedAt: memory.lastUsedAt,
      disabled: false,
    })));
  });
});
