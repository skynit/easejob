export type FieldKind =
  | 'text'
  | 'email'
  | 'tel'
  | 'url'
  | 'number'
  | 'date'
  | 'textarea'
  | 'select'
  | 'radio'
  | 'checkbox'
  | 'file'
  | 'contenteditable'
  | 'unknown';

export interface CandidateProfile {
  basics: {
    fullName?: string;
    preferredName?: string;
    email?: string;
    phone?: string;
    location?: string;
    headline?: string;
    summary?: string;
  };
  links: Array<{ label: string; url: string }>;
  target: {
    roles: string[];
    locations: string[];
    salaryExpectation?: string;
    workAuthorization?: string;
    availability?: string;
  };
  education: Array<{
    school: string;
    degree?: string;
    major?: string;
    startDate?: string;
    endDate?: string;
    description?: string;
  }>;
  work: Array<{
    company: string;
    title: string;
    location?: string;
    startDate?: string;
    endDate?: string;
    current?: boolean;
    description?: string;
    highlights: string[];
  }>;
  projects: Array<{
    name: string;
    role?: string;
    url?: string;
    description?: string;
    highlights: string[];
  }>;
  skills: string[];
  certificates: Array<{ name: string; issuer?: string; date?: string }>;
  languages: Array<{ name: string; level?: string }>;
  customAnswers: Array<{ question: string; answer: string }>;
}

export interface FormFieldSnapshot {
  id: string;
  selector: string;
  kind: FieldKind;
  label?: string;
  placeholder?: string;
  name?: string;
  inputType?: string;
  ariaLabel?: string;
  nearbyText?: string;
  required: boolean;
  disabled: boolean;
  readonly: boolean;
  options: Array<{ label: string; value: string }>;
  currentValue?: string | boolean;
  semanticHints?: FieldSemanticHint[];
  adapterMeta?: {
    adapterId: string;
    componentType?: string;
    groupLabel?: string;
  };
}

export interface FormSnapshot {
  url: string;
  title: string;
  capturedAt: string;
  adapterId?: string;
  fields: FormFieldSnapshot[];
}

export interface FillPlanItem {
  fieldId: string;
  selector: string;
  label?: string;
  kind: FieldKind;
  value: string | boolean | string[];
  confidence: number;
  source: string;
  needsReview: boolean;
  reason?: string;
}

export interface FillPlan {
  url: string;
  generatedAt: string;
  items: FillPlanItem[];
  warnings: string[];
}

export interface LocalRuleMatch {
  fieldId: string;
  selector: string;
  label?: string;
  kind: FieldKind;
  semantic: string;
  value: string | boolean | string[];
  confidence: number;
  source: string;
  needsReview: boolean;
  reason: string;
}

export interface JobContext {
  domain: string;
  companyName?: string;
  jobTitle?: string;
  jobDescription?: string;
  sourceUrl: string;
  notes?: string;
}

export interface ResumeVariant {
  id: string;
  name: string;
  sourceType: 'original' | 'generated' | 'manual';
  profile: CandidateProfile;
  createdAt: string;
  updatedAt: string;
  baseVariantId?: string;
  jobContext?: JobContext;
}

export interface FieldMemory {
  id: string;
  domain: string;
  jobContextKey: string;
  fieldSemantic: string;
  value: string | boolean | string[];
  confidence: number;
  lastUsedAt: string;
  usageCount: number;
  fieldLabel?: string;
  fieldKind?: FieldKind;
  selectorHint?: string;
  source?: string;
  jobContext?: JobContext;
  updatedAt?: string;
  disabled?: boolean;
}

export interface MemoryMatch {
  fieldId: string;
  fieldSemantic: string;
  memory: FieldMemory;
  matchScope: 'exactJob' | 'sameDomain';
}

export interface FieldMemoryExport {
  schemaVersion: 1;
  exportedAt: string;
  memories: FieldMemory[];
}

export interface FieldSemanticHint {
  fieldId: string;
  semantic: string;
  confidence: number;
  reason: string;
}

export interface FieldMappingRow {
  fieldId: string;
  fieldLabel: string;
  kind: FieldKind;
  selector: string;
  currentValue?: string | boolean;
  planValue?: string | boolean | string[];
  confidence?: number;
  source?: string;
  needsReview?: boolean;
  memory?: FieldMemory;
}

export interface FieldMappingData {
  rows: FieldMappingRow[];
  memories: FieldMemory[];
  exportJson: FieldMemoryExport;
}

export interface AssistantState {
  snapshot: FormSnapshot | null;
  jobContext: JobContext | null;
  selectedVariantId?: string;
  fillPlan: FillPlan | null;
  memoryMatches: MemoryMatch[];
}

export interface ExtensionSettings {
  apiKey?: string;
  apiBaseUrl: string;
  model: 'deepseek-v4-flash' | 'deepseek-v4-pro' | string;
  language: 'zh-CN' | 'en-US';
}

export interface ApiTestResult {
  ok: boolean;
  model: string;
  message: string;
}

export type RuntimeMessage =
  | { type: 'SCAN_FORM' }
  | { type: 'TOGGLE_ASSISTANT' }
  | { type: 'GENERATE_FILL_PLAN'; snapshot: FormSnapshot; variantId?: string; jobContext?: JobContext }
  | { type: 'APPLY_FILL_PLAN'; plan: FillPlan }
  | { type: 'PARSE_RESUME'; resumeText: string; variantName?: string }
  | { type: 'GET_ASSISTANT_DATA'; snapshot?: FormSnapshot; jobContext?: JobContext }
  | { type: 'SAVE_FIELD_MEMORIES'; plan: FillPlan; jobContext: JobContext; snapshot?: FormSnapshot }
  | { type: 'GET_FIELD_MAPPING_DATA'; snapshot?: FormSnapshot; plan?: FillPlan; jobContext?: JobContext }
  | { type: 'SAVE_FIELD_MEMORY_TABLE'; memories: FieldMemory[] }
  | { type: 'IMPORT_FIELD_MEMORY_JSON'; payload: unknown; mode?: 'merge' | 'replace' }
  | { type: 'GET_RESUME_VARIANTS' }
  | { type: 'SAVE_RESUME_VARIANT'; variant: ResumeVariant }
  | { type: 'DELETE_RESUME_VARIANT'; variantId: string }
  | { type: 'OPTIMIZE_RESUME_VARIANT'; baseVariantId: string; jobContext: JobContext; variantName?: string };
