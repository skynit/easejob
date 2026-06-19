import { browser } from 'wxt/browser';
import type { CandidateProfile, ExtensionSettings, FieldMemory, JobContext, ResumeVariant } from '../types';
import { candidateProfileSchema, emptyCandidateProfile, fieldMemorySchema, resumeVariantSchema } from '../schemas';
import { buildJobContextKey as buildMemoryJobContextKey, normalizeFieldMemories } from './field-memory';

const SETTINGS_KEY = 'easyjob.settings';
const PROFILE_KEY = 'easyjob.profile';
const VARIANTS_KEY = 'easyjob.resumeVariants';
const ACTIVE_VARIANT_KEY = 'easyjob.activeResumeVariantId';
const MEMORIES_KEY = 'easyjob.fieldMemories';

export const defaultSettings: ExtensionSettings = {
  apiBaseUrl: 'https://api.deepseek.com',
  model: 'deepseek-v4-flash',
  language: 'zh-CN',
};

export async function getSettings(): Promise<ExtensionSettings> {
  const stored = await browser.storage.local.get(SETTINGS_KEY);
  return { ...defaultSettings, ...(stored[SETTINGS_KEY] as Partial<ExtensionSettings> | undefined) };
}

export async function saveSettings(settings: ExtensionSettings): Promise<void> {
  await browser.storage.local.set({ [SETTINGS_KEY]: settings });
}

export async function getCandidateProfile(): Promise<CandidateProfile> {
  const [activeVariant, stored] = await Promise.all([
    getActiveResumeVariant(),
    browser.storage.local.get(PROFILE_KEY),
  ]);
  if (activeVariant) return activeVariant.profile;
  const parsed = candidateProfileSchema.safeParse(stored[PROFILE_KEY]);
  return parsed.success ? parsed.data : emptyCandidateProfile();
}

export async function saveCandidateProfile(profile: CandidateProfile): Promise<void> {
  const parsed = candidateProfileSchema.parse(profile);
  const now = new Date().toISOString();
  const variants = await getResumeVariants();
  const original = variants.find((variant) => variant.sourceType === 'original') || createResumeVariant({
    name: '默认简历',
    sourceType: 'original',
    profile: parsed,
  });
  const nextOriginal: ResumeVariant = {
    ...original,
    profile: parsed,
    updatedAt: now,
  };
  const nextVariants = upsertVariant(variants, nextOriginal);
  await browser.storage.local.set({
    [PROFILE_KEY]: parsed,
    [VARIANTS_KEY]: nextVariants,
    [ACTIVE_VARIANT_KEY]: nextOriginal.id,
  });
}

export async function clearAllData(): Promise<void> {
  await browser.storage.local.remove([SETTINGS_KEY, PROFILE_KEY, VARIANTS_KEY, ACTIVE_VARIANT_KEY, MEMORIES_KEY]);
}

export function createResumeVariant(input: {
  name: string;
  sourceType: ResumeVariant['sourceType'];
  profile: CandidateProfile;
  baseVariantId?: string;
  jobContext?: JobContext;
}): ResumeVariant {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name: input.name,
    sourceType: input.sourceType,
    profile: candidateProfileSchema.parse(input.profile),
    createdAt: now,
    updatedAt: now,
    baseVariantId: input.baseVariantId,
    jobContext: input.jobContext,
  };
}

export async function getResumeVariants(): Promise<ResumeVariant[]> {
  const stored = await browser.storage.local.get([VARIANTS_KEY, PROFILE_KEY]);
  const parsed = resumeVariantSchema.array().safeParse(stored[VARIANTS_KEY]);
  if (parsed.success && parsed.data.length > 0) return parsed.data;

  const legacyProfile = candidateProfileSchema.safeParse(stored[PROFILE_KEY]);
  if (!legacyProfile.success) return [];

  const original = createResumeVariant({
    name: legacyProfile.data.basics.fullName ? `${legacyProfile.data.basics.fullName} · 默认简历` : '默认简历',
    sourceType: 'original',
    profile: legacyProfile.data,
  });
  await browser.storage.local.set({ [VARIANTS_KEY]: [original], [ACTIVE_VARIANT_KEY]: original.id });
  return [original];
}

export async function getActiveResumeVariant(): Promise<ResumeVariant | undefined> {
  const stored = await browser.storage.local.get(ACTIVE_VARIANT_KEY);
  const variants = await getResumeVariants();
  const activeId = stored[ACTIVE_VARIANT_KEY] as string | undefined;
  return variants.find((variant) => variant.id === activeId) || variants[0];
}

export async function setActiveResumeVariant(variantId: string): Promise<void> {
  await browser.storage.local.set({ [ACTIVE_VARIANT_KEY]: variantId });
}

export async function saveResumeVariant(variant: ResumeVariant): Promise<ResumeVariant> {
  const parsed = resumeVariantSchema.parse({ ...variant, updatedAt: new Date().toISOString() });
  const variants = await getResumeVariants();
  await browser.storage.local.set({
    [VARIANTS_KEY]: upsertVariant(variants, parsed),
    [ACTIVE_VARIANT_KEY]: parsed.id,
    [PROFILE_KEY]: parsed.profile,
  });
  return parsed;
}

export async function deleteResumeVariant(variantId: string): Promise<ResumeVariant[]> {
  const variants = await getResumeVariants();
  const nextVariants = variants.filter((variant) => variant.id !== variantId || variant.sourceType === 'original');
  const active = nextVariants[0];
  await browser.storage.local.set({
    [VARIANTS_KEY]: nextVariants,
    [ACTIVE_VARIANT_KEY]: active?.id,
    [PROFILE_KEY]: active?.profile || emptyCandidateProfile(),
  });
  return nextVariants;
}

export async function getFieldMemories(): Promise<FieldMemory[]> {
  const stored = await browser.storage.local.get(MEMORIES_KEY);
  return normalizeFieldMemories(stored[MEMORIES_KEY]);
}

export async function saveFieldMemories(memories: FieldMemory[]): Promise<void> {
  await browser.storage.local.set({ [MEMORIES_KEY]: fieldMemorySchema.array().parse(memories) });
}

export function buildJobContextKey(jobContext: JobContext): string {
  return buildMemoryJobContextKey(jobContext);
}

function upsertVariant(variants: ResumeVariant[], variant: ResumeVariant): ResumeVariant[] {
  const index = variants.findIndex((item) => item.id === variant.id);
  if (index === -1) return [...variants, variant];
  return variants.map((item) => item.id === variant.id ? variant : item);
}
