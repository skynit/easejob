import type { FieldMappingData, FieldMemory, FillPlan, FillPlanItem, FormSnapshot, JobContext, MemoryMatch, ResumeVariant, RuntimeMessage } from '../types';
import { applyFillPlanToPage, scanPageForm } from './page-agent';

export type AssistantData = {
  variants: ResumeVariant[];
  activeVariantId?: string;
  memoryMatches: MemoryMatch[];
  mappingData?: FieldMappingData;
};

export type AssistantController = {
  snapshot: FormSnapshot | null;
  plan: FillPlan | null;
  data: AssistantData;
  selectedVariantId: string;
  selectedVariantName: string;
  planDirty: boolean;
  contextAppliedAt?: string;
  busy: boolean;
  message: string;
  jobContext: JobContext;
  refreshData: () => Promise<void>;
  scan: () => Promise<void>;
  generate: () => Promise<void>;
  apply: () => Promise<void>;
  optimize: () => Promise<void>;
  loadFieldMappingData: () => Promise<FieldMappingData>;
  saveFieldMemoryTable: (memories: FieldMemory[]) => Promise<FieldMappingData>;
  importFieldMemoryJson: (payload: unknown, mode?: 'merge' | 'replace') => Promise<FieldMappingData>;
  updateJobField: (field: keyof Pick<JobContext, 'companyName' | 'jobTitle' | 'jobDescription'>, value: string) => void;
  updateVariant: (variantId: string) => void;
  updatePlanValue: (index: number, value: string) => void;
};

type RuntimeLike = {
  sendMessage<T = unknown>(message: RuntimeMessage): Promise<T>;
};

export function createAssistantController(onChange: () => void, runtime: RuntimeLike): AssistantController {
  const controller: AssistantController = {
    snapshot: null,
    plan: null,
    data: { variants: [], memoryMatches: [] },
    selectedVariantId: '',
    selectedVariantName: '',
    planDirty: false,
    contextAppliedAt: undefined,
    busy: false,
    message: '点击“扫描页面”开始识别当前招聘表单',
    jobContext: inferJobContext(),
    refreshData,
    scan,
    generate,
    apply,
    optimize,
    loadFieldMappingData,
    saveFieldMemoryTable,
    importFieldMemoryJson,
    updateJobField,
    updateVariant,
    updatePlanValue,
  };

  const send = <T>(payload: RuntimeMessage) => runtime.sendMessage<T>(payload);

  async function refreshData() {
    controller.data = await send<AssistantData>({
      type: 'GET_ASSISTANT_DATA',
      snapshot: controller.snapshot || undefined,
      jobContext: controller.jobContext,
    });
    controller.selectedVariantId = controller.selectedVariantId || controller.data.activeVariantId || controller.data.variants[0]?.id || '';
    controller.selectedVariantName = controller.data.variants.find((variant) => variant.id === controller.selectedVariantId)?.name || '';
    onChange();
  }

  async function scan() {
    controller.busy = true;
    controller.message = '正在扫描页面...';
    onChange();
    try {
      const inferredContext = inferJobContext();
      controller.snapshot = scanPageForm();
      controller.jobContext = {
        ...controller.jobContext,
        companyName: controller.jobContext.companyName || inferredContext.companyName,
        jobTitle: controller.jobContext.jobTitle || inferredContext.jobTitle,
        jobDescription: controller.jobContext.jobDescription || inferredContext.jobDescription,
        domain: location.hostname,
        sourceUrl: location.href,
      };
      controller.planDirty = Boolean(controller.plan);
      await refreshData();
      controller.message = `识别到 ${controller.snapshot.fields.length} 个字段${controller.planDirty ? '，请重新生成计划' : ''}`;
    } catch (error) {
      controller.message = error instanceof Error ? error.message : String(error);
    } finally {
      controller.busy = false;
      onChange();
    }
  }

  async function generate() {
    if (!controller.snapshot) await scan();
    if (!controller.snapshot) return;
    controller.busy = true;
    controller.message = '正在生成填写计划...';
    onChange();
    try {
      controller.plan = await send<FillPlan>({
        type: 'GENERATE_FILL_PLAN',
        snapshot: controller.snapshot,
        variantId: controller.selectedVariantId || undefined,
        jobContext: controller.jobContext,
      });
      await refreshData();
      controller.planDirty = false;
      controller.contextAppliedAt = new Date().toISOString();
      controller.message = `已生成 ${controller.plan.items.length} 个字段，支持直接编辑后填写`;
    } catch (error) {
      controller.message = error instanceof Error ? error.message : String(error);
    } finally {
      controller.busy = false;
      onChange();
    }
  }

  async function apply() {
    if (!controller.plan) return;
    if (controller.planDirty) {
      controller.message = '当前计划未使用最新岗位上下文或简历版本，请先重新生成计划';
      onChange();
      return;
    }
    controller.busy = true;
    controller.message = '正在填写页面...';
    onChange();
    try {
      await send({ type: 'SAVE_FIELD_MEMORIES', plan: controller.plan, jobContext: controller.jobContext, snapshot: controller.snapshot || undefined });
      const result = applyFillPlanToPage(controller.plan);
      controller.message = `已填写 ${result.applied} 个字段${result.failed.length ? `，${result.failed.length} 个需要手动处理` : ''}`;
    } catch (error) {
      controller.message = error instanceof Error ? error.message : String(error);
    } finally {
      controller.busy = false;
      onChange();
    }
  }

  async function optimize() {
    if (!controller.selectedVariantId) {
      controller.message = '请先在设置页创建或上传一份简历';
      onChange();
      return;
    }
    controller.busy = true;
    controller.message = '正在生成投递版本简历...';
    onChange();
    try {
      const variant = await send<ResumeVariant>({
        type: 'OPTIMIZE_RESUME_VARIANT',
        baseVariantId: controller.selectedVariantId,
        jobContext: controller.jobContext,
      });
      controller.selectedVariantId = variant.id;
      controller.selectedVariantName = variant.name;
      controller.planDirty = Boolean(controller.plan);
      await refreshData();
      controller.message = `已生成投递版本：${variant.name}，重新生成计划后生效`;
    } catch (error) {
      controller.message = error instanceof Error ? error.message : String(error);
    } finally {
      controller.busy = false;
      onChange();
    }
  }

  async function loadFieldMappingData() {
    const data = await send<FieldMappingData>({
      type: 'GET_FIELD_MAPPING_DATA',
      snapshot: controller.snapshot || undefined,
      plan: controller.plan || undefined,
      jobContext: controller.jobContext,
    });
    controller.data.mappingData = data;
    onChange();
    return data;
  }

  async function saveFieldMemoryTable(memories: FieldMemory[]) {
    const data = await send<FieldMappingData>({
      type: 'SAVE_FIELD_MEMORY_TABLE',
      memories,
    });
    controller.data.mappingData = data;
    await refreshData();
    return data;
  }

  async function importFieldMemoryJson(payload: unknown, mode: 'merge' | 'replace' = 'merge') {
    const data = await send<FieldMappingData>({
      type: 'IMPORT_FIELD_MEMORY_JSON',
      payload,
      mode,
    });
    controller.data.mappingData = data;
    await refreshData();
    return data;
  }

  function updateJobField(field: keyof Pick<JobContext, 'companyName' | 'jobTitle' | 'jobDescription'>, value: string) {
    controller.jobContext[field] = value;
    controller.planDirty = Boolean(controller.plan);
    controller.message = controller.planDirty ? '岗位上下文已变更，请重新生成计划后再填写' : controller.message;
    onChange();
  }

  function updateVariant(variantId: string) {
    controller.selectedVariantId = variantId;
    controller.selectedVariantName = controller.data.variants.find((variant) => variant.id === variantId)?.name || '';
    controller.planDirty = Boolean(controller.plan);
    controller.message = controller.planDirty ? '已切换简历版本，重新生成计划后生效' : `已选择简历版本：${controller.selectedVariantName || variantId}`;
    onChange();
  }

  function updatePlanValue(index: number, value: string) {
    if (!controller.plan) return;
    controller.plan = {
      ...controller.plan,
      items: controller.plan.items.map((item, itemIndex) => itemIndex === index ? coercePlanValue(item, value) : item),
    };
    onChange();
  }

  return controller;
}

export function inferJobContext(): JobContext {
  const title = document.title.replace(/\s+/g, ' ').trim();
  const h1 = document.querySelector('h1')?.textContent?.replace(/\s+/g, ' ').trim();
  const description = Array.from(document.querySelectorAll('main, article, [class*="job"], [class*="description"], [id*="job"], [id*="description"]'))
    .map((element) => element.textContent?.replace(/\s+/g, ' ').trim() || '')
    .find((text) => text.length > 160);

  return {
    domain: location.hostname,
    companyName: guessCompanyName(title),
    jobTitle: h1 || title.split(/[-_|]/)[0]?.trim() || title,
    jobDescription: description?.slice(0, 4000),
    sourceUrl: location.href,
  };
}

export function planValueToText(item: FillPlanItem): string {
  if (Array.isArray(item.value)) return item.value.join(', ');
  return String(item.value);
}

function guessCompanyName(title: string): string | undefined {
  const parts = title.split(/[-_|]/).map((part) => part.trim()).filter(Boolean);
  return parts.length > 1 ? parts.at(-1) : undefined;
}

function coercePlanValue(item: FillPlanItem, text: string): FillPlanItem {
  if (typeof item.value === 'boolean') {
    return { ...item, value: /^(true|yes|1|on|是|同意)$/i.test(text.trim()), source: `memory-edit:${item.source}`, needsReview: true };
  }
  if (Array.isArray(item.value)) {
    return { ...item, value: text.split(',').map((part) => part.trim()).filter(Boolean), source: `memory-edit:${item.source}`, needsReview: true };
  }
  return { ...item, value: text, source: `memory-edit:${item.source}`, needsReview: true };
}
