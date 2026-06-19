<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { browser } from 'wxt/browser';
import {
  Bot,
  BrainCircuit,
  CheckCircle2,
  ExternalLink,
  FileScan,
  Languages,
  PanelRightOpen,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from '@lucide/vue';
import {
  NAlert,
  NButton,
  NButtonGroup,
  NCard,
  NConfigProvider,
  NDivider,
  NEmpty,
  NFlex,
  NGrid,
  NGridItem,
  NIcon,
  NList,
  NListItem,
  NScrollbar,
  NSpace,
  NStatistic,
  NTag,
  type GlobalThemeOverrides,
} from 'naive-ui';
import type { FillPlan, FormSnapshot, RuntimeMessage } from '../../src/types';
import { createI18n, type Locale } from '../../src/lib/i18n';
import { easyJobThemeOverrides } from '../../src/lib/ui-theme';
import { getSettings, saveSettings } from '../../src/lib/storage';

type ApplyResult = { applied: number; failed: Array<{ selector: string; reason: string }> };

const loading = ref(false);
const status = ref('');
const error = ref('');
const locale = ref<Locale>('zh-CN');
const snapshot = ref<FormSnapshot | null>(null);
const plan = ref<FillPlan | null>(null);
const applyResult = ref<ApplyResult | null>(null);
const { t } = createI18n(locale);

const actionableItems = computed(() => plan.value?.items.filter((item) => !item.needsReview) || []);
const reviewItems = computed(() => plan.value?.items.filter((item) => item.needsReview) || []);
const averageConfidence = computed(() => {
  if (!plan.value?.items.length) return 0;
  const total = plan.value.items.reduce((sum, item) => sum + item.confidence, 0);
  return Math.round((total / plan.value.items.length) * 100);
});
const pageHost = computed(() => {
  if (!snapshot.value?.url) return '-';
  try {
    return new URL(snapshot.value.url).host;
  } catch {
    return snapshot.value.url;
  }
});
const workflowStep = computed(() => {
  if (applyResult.value) return 3;
  if (plan.value) return 2;
  if (snapshot.value) return 1;
  return 0;
});

const themeOverrides: GlobalThemeOverrides = easyJobThemeOverrides;

async function sendMessage<T>(message: RuntimeMessage): Promise<T> {
  return browser.runtime.sendMessage(message) as Promise<T>;
}

async function loadSettings() {
  const settings = await getSettings();
  locale.value = settings.language;
  status.value = t('popup.statusIdle');
}

async function setLanguage(nextLocale: Locale) {
  locale.value = nextLocale;
  const settings = await getSettings();
  await saveSettings({ ...settings, language: nextLocale });
  if (!loading.value && !error.value) status.value = t('popup.statusIdle');
}

async function analyzePage() {
  loading.value = true;
  error.value = '';
  status.value = t('popup.statusScanning');
  applyResult.value = null;

  try {
    snapshot.value = await sendMessage<FormSnapshot>({ type: 'SCAN_FORM' });
    status.value = t('popup.statusPlanning', { count: snapshot.value.fields.length });
    plan.value = await sendMessage<FillPlan>({ type: 'GENERATE_FILL_PLAN', snapshot: snapshot.value });
    status.value = t('popup.statusReady', { count: plan.value.items.length });
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
    status.value = '';
  } finally {
    loading.value = false;
  }
}

async function applyPlan() {
  if (!plan.value) return;
  loading.value = true;
  error.value = '';
  status.value = t('popup.statusFilling');

  try {
    applyResult.value = await sendMessage<ApplyResult>({ type: 'APPLY_FILL_PLAN', plan: plan.value });
    status.value = t('popup.statusApplied', { count: applyResult.value.applied || 0 });
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
    status.value = '';
  } finally {
    loading.value = false;
  }
}

async function openFloatingAssistant() {
  loading.value = true;
  error.value = '';
  status.value = '正在当前页面打开悬浮助手...';
  try {
    await sendMessage({ type: 'TOGGLE_ASSISTANT' });
    status.value = '悬浮助手已打开，可在页面右下角继续操作。';
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
    status.value = '';
  } finally {
    loading.value = false;
  }
}

function formatValue(value: string | boolean | string[]) {
  if (Array.isArray(value)) return value.join(', ');
  return typeof value === 'boolean' ? (value ? 'true' : 'false') : value;
}

function openOptions() {
  void browser.tabs.create({
    url: browser.runtime.getURL('/options.html'),
  });
}

function icon(component: unknown) {
  return component;
}

onMounted(loadSettings);
</script>

<template>
  <NConfigProvider :theme-overrides="themeOverrides">
    <main class="popup-shell apple-popup">
      <NCard class="hero-card apple-hero" :bordered="false" embedded>
        <div class="hero-topline">
          <NTag size="small" round type="success" :bordered="false" class="status-pill">
            <template #icon>
              <NIcon><Sparkles /></NIcon>
            </template>
            {{ t('popup.statusIdle') }}
          </NTag>

          <NFlex align="center" :size="6" :wrap="false">
            <NButtonGroup size="small">
              <NButton tertiary :type="locale === 'zh-CN' ? 'primary' : 'default'" @click="setLanguage('zh-CN')">
                <template #icon>
                  <NIcon><Languages /></NIcon>
                </template>
                中文
              </NButton>
              <NButton tertiary :type="locale === 'en-US' ? 'primary' : 'default'" @click="setLanguage('en-US')">EN</NButton>
            </NButtonGroup>
            <NButton tertiary circle size="small" @click="openOptions">
              <template #icon>
                <NIcon><ExternalLink /></NIcon>
              </template>
            </NButton>
          </NFlex>
        </div>

        <NFlex justify="space-between" align="end" class="hero-main" :wrap="false">
          <div class="hero-copy">
            <h1>{{ t('common.appName') }}</h1>
            <p>{{ t('popup.subtitle') }}</p>
            <div class="hero-meta">
              <span><ShieldCheck :size="13" /> activeTab</span>
              <span><Bot :size="13" /> DeepSeek</span>
            </div>
          </div>

          <div class="hero-device" aria-hidden="true">
            <div class="device-screen">
              <span></span>
              <span></span>
              <span></span>
            </div>
          </div>
        </NFlex>
      </NCard>

      <NGrid :cols="3" :x-gap="8" :y-gap="8" class="workflow-grid">
        <NGridItem>
          <NCard size="small" :segmented="{ content: true }" :class="{ active: workflowStep >= 0 }">
            <NFlex vertical :size="4">
              <NIcon size="18"><FileScan /></NIcon>
              <strong>{{ t('popup.workflowScan') }}</strong>
            </NFlex>
          </NCard>
        </NGridItem>
        <NGridItem>
          <NCard size="small" :segmented="{ content: true }" :class="{ active: workflowStep >= 2 }">
            <NFlex vertical :size="4">
              <NIcon size="18"><BrainCircuit /></NIcon>
              <strong>{{ t('popup.workflowPlan') }}</strong>
            </NFlex>
          </NCard>
        </NGridItem>
        <NGridItem>
          <NCard size="small" :segmented="{ content: true }" :class="{ active: workflowStep >= 3 }">
            <NFlex vertical :size="4">
              <NIcon size="18"><CheckCircle2 /></NIcon>
              <strong>{{ t('popup.workflowFill') }}</strong>
            </NFlex>
          </NCard>
        </NGridItem>
      </NGrid>

      <NCard size="small" class="command-card" :bordered="false" embedded>
        <NFlex justify="space-between" align="center" :wrap="false">
          <div>
            <h2>{{ t('popup.pageSnapshot') }}</h2>
            <p>{{ pageHost }}</p>
          </div>
          <NButton quaternary size="small" @click="openOptions">
            <template #icon>
              <NIcon><ExternalLink /></NIcon>
            </template>
            {{ t('common.options') }}
          </NButton>
        </NFlex>

        <NDivider />

        <NGrid :cols="3" :x-gap="8">
          <NGridItem>
            <NStatistic :label="t('popup.fields')" :value="snapshot?.fields.length || 0" />
          </NGridItem>
          <NGridItem>
            <NStatistic :label="t('common.ready')" :value="actionableItems.length" />
          </NGridItem>
          <NGridItem>
            <NStatistic :label="t('common.confidence')" :value="`${averageConfidence}%`" />
          </NGridItem>
        </NGrid>

        <NFlex class="action-stack" :size="8" vertical>
          <NButton block size="large" type="primary" :disabled="loading" @click="openFloatingAssistant">
            <template #icon>
              <NIcon><PanelRightOpen /></NIcon>
            </template>
            打开悬浮助手
          </NButton>
          <NButton block size="large" :disabled="loading" @click="analyzePage">
            <template #icon>
              <NIcon>
                <component :is="plan ? RotateCcw : FileScan" />
              </NIcon>
            </template>
            {{ loading ? t('popup.primaryLoading') : (plan ? t('popup.rescan') : t('popup.primaryIdle')) }}
          </NButton>
          <NButton block size="large" secondary :disabled="loading || !plan" @click="applyPlan">
            <template #icon>
              <NIcon><CheckCircle2 /></NIcon>
            </template>
            {{ t('popup.fillOnce') }}
          </NButton>
        </NFlex>

        <NAlert v-if="status" type="success" :show-icon="false">{{ status }}</NAlert>
        <NAlert v-if="error" type="error" :show-icon="false">{{ error }}</NAlert>
        <p class="assistive">{{ t('popup.setupHint') }}</p>
      </NCard>

      <NCard size="small" class="safety-card" :bordered="false" embedded>
        <NFlex align="center" :size="8">
          <NIcon size="18"><ShieldCheck /></NIcon>
          <strong>{{ t('popup.safetyTitle') }}</strong>
        </NFlex>
        <p>{{ t('popup.safetyCopy') }}</p>
      </NCard>

      <NCard size="small" class="preview-card" :bordered="false" embedded>
        <NFlex justify="space-between" align="center" :wrap="false">
          <div>
            <h2>{{ t('popup.previewTitle') }}</h2>
            <p>{{ plan ? `${plan.items.length} items` : t('popup.previewEmpty') }}</p>
          </div>
          <NTag v-if="reviewItems.length" round type="warning" :bordered="false">
            {{ reviewItems.length }} {{ t('common.review') }}
          </NTag>
        </NFlex>

        <NDivider />

        <NScrollbar style="max-height: 280px">
          <NList v-if="plan" bordered>
            <NListItem v-for="item in plan.items" :key="item.fieldId + item.selector" class="preview-item" :class="{ review: item.needsReview }">
              <NFlex vertical :size="6">
                <NFlex justify="space-between" align="center" :wrap="false">
                  <strong>{{ item.label || item.selector }}</strong>
                  <NTag size="small" round :type="item.needsReview ? 'warning' : 'success'" :bordered="false">
                    {{ Math.round(item.confidence * 100) }}%
                  </NTag>
                </NFlex>
                <p>{{ formatValue(item.value) }}</p>
                <NFlex justify="space-between" align="center" :wrap="false">
                  <span>{{ item.source }}</span>
                  <span v-if="item.needsReview">{{ t('popup.needsReview') }}</span>
                </NFlex>
                <small v-if="item.reason">{{ item.reason }}</small>
              </NFlex>
            </NListItem>
          </NList>
          <NEmpty v-else :description="t('popup.previewEmpty')" />
        </NScrollbar>
      </NCard>

      <NAlert v-if="plan?.warnings.length || applyResult?.failed.length" type="warning">
        <template #header>{{ t('common.warnings') }}</template>
        <NSpace vertical :size="6">
          <span v-for="warning in plan?.warnings || []" :key="warning">{{ warning }}</span>
          <span v-if="applyResult?.failed.length">{{ t('popup.failedCount', { count: applyResult.failed.length }) }}</span>
          <span v-for="failure in applyResult?.failed || []" :key="failure.selector">{{ failure.selector }}: {{ failure.reason }}</span>
        </NSpace>
      </NAlert>
    </main>
  </NConfigProvider>
</template>
