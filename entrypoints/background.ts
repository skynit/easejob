import { browser } from 'wxt/browser';
import type { FieldMemory, FillPlan, FormFieldSnapshot, FormSnapshot, JobContext, MemoryMatch, RuntimeMessage } from '../src/types';
import { applyFillPlanToPage, scanPageForm } from '../src/content/page-agent';
import { generateFillPlan, optimizeResumeVariant, parseResumeProfile } from '../src/lib/deepseek';
import {
  buildFieldMappingData,
  findMemoryMatchesForFields,
  mergeFieldMemoryTables,
  parseFieldMemoryImport,
  upsertPlanMemories,
} from '../src/lib/field-memory';
import {
  createResumeVariant,
  deleteResumeVariant,
  getActiveResumeVariant,
  getCandidateProfile,
  getFieldMemories,
  getResumeVariants,
  getSettings,
  saveCandidateProfile,
  saveFieldMemories,
  saveResumeVariant,
} from '../src/lib/storage';

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message: RuntimeMessage) => handleMessage(message));
  browser.action.onClicked.addListener(() => {
    void toggleAssistant();
  });
});

async function handleMessage(message: RuntimeMessage): Promise<unknown> {
  switch (message.type) {
    case 'SCAN_FORM':
      return scanActiveTab();
    case 'TOGGLE_ASSISTANT':
      return toggleAssistant();
    case 'GENERATE_FILL_PLAN':
      return generatePlan(message.snapshot, message.variantId, message.jobContext);
    case 'APPLY_FILL_PLAN':
      return applyPlan(message.plan);
    case 'PARSE_RESUME':
      return parseResume(message.resumeText, message.variantName);
    case 'GET_ASSISTANT_DATA':
      return getAssistantData(message.snapshot, message.jobContext);
    case 'SAVE_FIELD_MEMORIES':
      return rememberPlanEdits(message.plan, message.jobContext, message.snapshot);
    case 'GET_FIELD_MAPPING_DATA':
      return getFieldMappingData(message.snapshot, message.plan, message.jobContext);
    case 'SAVE_FIELD_MEMORY_TABLE':
      return saveMemoryTable(message.memories);
    case 'IMPORT_FIELD_MEMORY_JSON':
      return importMemoryJson(message.payload, message.mode);
    case 'GET_RESUME_VARIANTS':
      return getResumeVariants();
    case 'SAVE_RESUME_VARIANT':
      return saveResumeVariant(message.variant);
    case 'DELETE_RESUME_VARIANT':
      return deleteResumeVariant(message.variantId);
    case 'OPTIMIZE_RESUME_VARIANT':
      return optimizeVariant(message.baseVariantId, message.jobContext, message.variantName);
    default:
      throw new Error(`Unsupported message type: ${String((message as { type?: unknown }).type ?? 'unknown')}.`);
  }
}

async function getActiveTabId(): Promise<number> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error('No active tab found.');
  return tab.id;
}

async function scanActiveTab(): Promise<FormSnapshot> {
  const tabId = await getActiveTabId();
  const [result] = await browser.scripting.executeScript({
    target: { tabId },
    func: scanPageForm,
  });
  if (!result?.result) throw new Error('Unable to scan the active page.');
  return result.result as FormSnapshot;
}

async function toggleAssistant(): Promise<{ injected: boolean }> {
  const tabId = await getActiveTabId();
  await browser.scripting.executeScript({
    target: { tabId },
    files: ['/assistant-ui.js'],
  });
  return { injected: true };
}

async function applyPlan(plan: FillPlan): Promise<unknown> {
  const tabId = await getActiveTabId();
  const [result] = await browser.scripting.executeScript({
    target: { tabId },
    func: applyFillPlanToPage,
    args: [plan],
  });
  return result?.result;
}

async function generatePlan(snapshot: FormSnapshot, variantId?: string, jobContext?: JobContext): Promise<FillPlan> {
  const [settings, variants] = await Promise.all([getSettings(), getResumeVariants()]);
  const variant = variants.find((item) => item.id === variantId) || await getActiveResumeVariant();
  const profile = variant?.profile || await getCandidateProfile();
  const memoryMatches = await findMemoryMatches(snapshot.fields, jobContext);
  const plan = await generateFillPlan(settings, profile, snapshot, jobContext, memoryMatches);
  return applyMemoryMatches(plan, memoryMatches);
}

async function parseResume(resumeText: string, variantName?: string): Promise<unknown> {
  const settings = await getSettings();
  const profile = await parseResumeProfile(settings, resumeText);
  const variant = createResumeVariant({
    name: variantName || profile.basics.fullName ? `${profile.basics.fullName || '新简历'} · 原始简历` : '原始简历',
    sourceType: 'original',
    profile,
  });
  await saveResumeVariant(variant);
  await saveCandidateProfile(profile);
  return profile;
}

async function getAssistantData(snapshot?: FormSnapshot, jobContext?: JobContext): Promise<unknown> {
  const [settings, variants, activeVariant, memories] = await Promise.all([
    getSettings(),
    getResumeVariants(),
    getActiveResumeVariant(),
    getFieldMemories(),
  ]);
  return {
    settings,
    variants,
    activeVariantId: activeVariant?.id,
    memories,
    memoryMatches: snapshot ? await findMemoryMatches(snapshot.fields, jobContext) : [],
  };
}

async function rememberPlanEdits(plan: FillPlan, jobContext: JobContext, snapshot?: FormSnapshot): Promise<FieldMemory[]> {
  const existing = await getFieldMemories();
  const next = upsertPlanMemories({ existing, plan, snapshot, jobContext });
  await saveFieldMemories(next);
  return next;
}

async function getFieldMappingData(snapshot?: FormSnapshot, plan?: FillPlan, jobContext?: JobContext): Promise<unknown> {
  return buildFieldMappingData({
    snapshot,
    plan,
    jobContext,
    memories: await getFieldMemories(),
  });
}

async function saveMemoryTable(memories: FieldMemory[]): Promise<unknown> {
  await saveFieldMemories(memories);
  return buildFieldMappingData({ memories: await getFieldMemories() });
}

async function importMemoryJson(payload: unknown, mode: 'merge' | 'replace' = 'merge'): Promise<unknown> {
  const imported = parseFieldMemoryImport(payload);
  const next = mergeFieldMemoryTables(await getFieldMemories(), imported.memories, mode);
  await saveFieldMemories(next);
  return buildFieldMappingData({ memories: next });
}

async function optimizeVariant(baseVariantId: string, jobContext: JobContext, variantName?: string): Promise<unknown> {
  const [settings, variants] = await Promise.all([getSettings(), getResumeVariants()]);
  const base = variants.find((variant) => variant.id === baseVariantId) || variants[0];
  if (!base) throw new Error('No resume variant available to optimize.');

  const optimized = await optimizeResumeVariant(settings, base.profile, jobContext);
  const variant = createResumeVariant({
    name: variantName || optimized.variantName || `${jobContext.jobTitle || '投递版本'} · 优化简历`,
    sourceType: 'generated',
    profile: optimized.profile,
    baseVariantId: base.id,
    jobContext,
  });
  return saveResumeVariant(variant);
}

async function findMemoryMatches(fields: FormFieldSnapshot[], jobContext?: JobContext): Promise<MemoryMatch[]> {
  if (!jobContext) return [];
  return findMemoryMatchesForFields(fields, await getFieldMemories(), jobContext);
}

function applyMemoryMatches(plan: FillPlan, matches: MemoryMatch[]): FillPlan {
  if (matches.length === 0) return plan;
  return {
    ...plan,
    items: plan.items.map((item) => {
      const match = matches.find((candidate) => candidate.fieldId === item.fieldId);
      if (!match) return item;
      if (match.matchScope !== 'exactJob' && item.confidence >= 0.82 && !item.needsReview) {
        return {
          ...item,
          needsReview: item.needsReview || true,
          reason: item.reason || `Same-site memory suggests ${String(match.memory.value)} for ${match.fieldSemantic}.`,
        };
      }
      return {
        ...item,
        value: match.memory.value,
        source: `memory:${match.memory.fieldSemantic}`,
        confidence: match.matchScope === 'exactJob'
          ? Math.max(item.confidence, match.memory.confidence)
          : Math.min(Math.max(item.confidence, match.memory.confidence), 0.74),
        needsReview: true,
        reason: item.reason || (match.matchScope === 'exactJob'
          ? 'Loaded from exact job field memory. Review before filling.'
          : 'Loaded from same-site field memory. Review before filling.'),
      };
    }),
    warnings: [...plan.warnings, ...matches.map((match) => (
      match.matchScope === 'exactJob'
        ? `Exact memory matched ${match.fieldSemantic}.`
        : `Same-site memory suggested ${match.fieldSemantic}.`
    ))],
  };
}
