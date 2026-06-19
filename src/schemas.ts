import { z } from 'zod';

const stringArraySchema = z.preprocess((value) => {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return value ? [value] : [];
  if (value && typeof value === 'object') return Object.values(value);
  return [];
}, z.array(z.string()));

const customAnswersSchema = z.preprocess((value) => {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).map(([question, answer]) => ({
      question,
      answer: typeof answer === 'string' ? answer : JSON.stringify(answer),
    }));
  }
  return [];
}, z.array(z.object({
  question: z.string().default(''),
  answer: z.string().default(''),
})));

const linksSchema = z.preprocess((value) => {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).map(([label, url]) => ({
      label,
      url: typeof url === 'string' ? url : JSON.stringify(url),
    }));
  }
  return [];
}, z.array(z.object({ label: z.string().default(''), url: z.string().default('') })));

const certificatesSchema = z.preprocess((value) => {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return value ? [{ name: value }] : [];
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).map(([name, detail]) => ({
      name,
      issuer: typeof detail === 'string' ? detail : undefined,
    }));
  }
  return [];
}, z.array(z.object({
  name: z.string().default(''),
  issuer: z.string().optional(),
  date: z.string().optional(),
})));

const languagesSchema = z.preprocess((value) => {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return value ? [{ name: value }] : [];
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).map(([name, level]) => ({
      name,
      level: typeof level === 'string' ? level : undefined,
    }));
  }
  return [];
}, z.array(z.object({
  name: z.string().default(''),
  level: z.string().optional(),
})));

export const candidateProfileSchema = z.object({
  basics: z.object({
    fullName: z.string().optional(),
    preferredName: z.string().optional(),
    email: z.string().optional(),
    phone: z.string().optional(),
    location: z.string().optional(),
    headline: z.string().optional(),
    summary: z.string().optional(),
  }),
  links: linksSchema.default([]),
  target: z.object({
    roles: stringArraySchema.default([]),
    locations: stringArraySchema.default([]),
    salaryExpectation: z.string().optional(),
    workAuthorization: z.string().optional(),
    availability: z.string().optional(),
  }).default({ roles: [], locations: [] }),
  education: z.array(z.object({
    school: z.string().default(''),
    degree: z.string().optional(),
    major: z.string().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    description: z.string().optional(),
  })).default([]),
  work: z.array(z.object({
    company: z.string().default(''),
    title: z.string().default(''),
    location: z.string().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    current: z.boolean().optional(),
    description: z.string().optional(),
    highlights: stringArraySchema.default([]),
  })).default([]),
  projects: z.array(z.object({
    name: z.string().default(''),
    role: z.string().optional(),
    url: z.string().optional(),
    description: z.string().optional(),
    highlights: stringArraySchema.default([]),
  })).default([]),
  skills: stringArraySchema.default([]),
  certificates: certificatesSchema.default([]),
  languages: languagesSchema.default([]),
  customAnswers: customAnswersSchema.default([]),
});

export const fillPlanItemSchema = z.object({
  fieldId: z.string(),
  selector: z.string(),
  label: z.string().optional(),
  kind: z.enum([
    'text',
    'email',
    'tel',
    'url',
    'number',
    'date',
    'textarea',
    'select',
    'radio',
    'checkbox',
    'file',
    'contenteditable',
    'unknown',
  ]),
  value: z.preprocess((value) => value === null || value === undefined ? '' : value, z.union([z.string(), z.boolean(), z.array(z.string())])),
  confidence: z.number().min(0).max(1),
  source: z.string(),
  needsReview: z.boolean(),
  reason: z.string().optional(),
});

export const fillPlanSchema = z.object({
  url: z.string(),
  generatedAt: z.string(),
  items: z.array(fillPlanItemSchema),
  warnings: z.array(z.string()),
});

export const jobContextSchema = z.object({
  domain: z.string(),
  companyName: z.string().optional(),
  jobTitle: z.string().optional(),
  jobDescription: z.string().optional(),
  sourceUrl: z.string(),
  notes: z.string().optional(),
});

export const resumeVariantSchema = z.object({
  id: z.string(),
  name: z.string(),
  sourceType: z.enum(['original', 'generated', 'manual']),
  profile: candidateProfileSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  baseVariantId: z.string().optional(),
  jobContext: jobContextSchema.optional(),
});

export const fieldMemorySchema = z.object({
  id: z.string(),
  domain: z.string(),
  jobContextKey: z.string(),
  fieldSemantic: z.string(),
  value: z.union([z.string(), z.boolean(), z.array(z.string())]),
  confidence: z.number().min(0).max(1),
  lastUsedAt: z.string(),
  usageCount: z.number().int().min(1),
  fieldLabel: z.string().optional(),
  fieldKind: z.enum([
    'text',
    'email',
    'tel',
    'url',
    'number',
    'date',
    'textarea',
    'select',
    'radio',
    'checkbox',
    'file',
    'contenteditable',
    'unknown',
  ]).optional(),
  selectorHint: z.string().optional(),
  source: z.string().optional(),
  jobContext: jobContextSchema.optional(),
  updatedAt: z.string().optional(),
  disabled: z.boolean().optional(),
});

export const fieldMemoryExportSchema = z.object({
  schemaVersion: z.literal(1),
  exportedAt: z.string(),
  memories: z.array(fieldMemorySchema),
});

export const deepSeekFillResponseSchema = z.object({
  fillPlan: fillPlanSchema,
});

export const deepSeekProfileResponseSchema = z.object({
  profile: candidateProfileSchema,
});

export const deepSeekOptimizedResumeResponseSchema = z.object({
  variantName: z.string().optional(),
  profile: candidateProfileSchema,
  notes: z.array(z.string()).optional(),
});

export const emptyCandidateProfile = (): z.infer<typeof candidateProfileSchema> => ({
  basics: {},
  links: [],
  target: { roles: [], locations: [] },
  education: [],
  work: [],
  projects: [],
  skills: [],
  certificates: [],
  languages: [],
  customAnswers: [],
});
