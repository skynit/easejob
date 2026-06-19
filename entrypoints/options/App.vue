<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { browser } from 'wxt/browser';
import {
  BadgeCheck,
  BriefcaseBusiness,
  Database,
  FileJson,
  FileText,
  KeyRound,
  Languages,
  LayoutDashboard,
  ListChecks,
  LockKeyhole,
  PanelRightOpen,
  Save,
  ShieldCheck,
  Trash2,
  UploadCloud,
  Sparkles,
} from '@lucide/vue';
import {
  NAlert,
  NButton,
  NCard,
  NConfigProvider,
  NDescriptions,
  NDescriptionsItem,
  NDivider,
  NFlex,
  NForm,
  NFormItem,
  NGi,
  NGrid,
  NIcon,
  NInput,
  NMenu,
  NPopconfirm,
  NSelect,
  NSpace,
  NStatistic,
  NTag,
  NThing,
  NUpload,
  NUploadDragger,
  type GlobalThemeOverrides,
  type MenuOption,
  type UploadFileInfo,
} from 'naive-ui';
import type { CandidateProfile, ExtensionSettings, ResumeVariant, RuntimeMessage } from '../../src/types';
import { candidateProfileSchema, emptyCandidateProfile, resumeVariantSchema } from '../../src/schemas';
import {
  clearAllData,
  defaultSettings,
  getActiveResumeVariant,
  getCandidateProfile,
  getResumeVariants,
  getSettings,
  saveCandidateProfile,
  saveResumeVariant,
  saveSettings,
  deleteResumeVariant,
} from '../../src/lib/storage';
import { extractResumeText } from '../../src/lib/resume-extract';
import { testDeepSeekConnection } from '../../src/lib/deepseek';
import { createI18n, type Locale } from '../../src/lib/i18n';
import { easyJobThemeOverrides } from '../../src/lib/ui-theme';

type SectionKey = 'api' | 'resume' | 'profile' | 'privacy';

const settings = ref<ExtensionSettings>({ ...defaultSettings });
const profileJson = ref('');
const status = ref('');
const error = ref('');
const parsing = ref(false);
const testingApi = ref(false);
const activeSection = ref<SectionKey>('api');
const resumeVariants = ref<ResumeVariant[]>([]);
const activeVariantId = ref('');
const uploadFileList = ref<UploadFileInfo[]>([]);
const themeOverrides: GlobalThemeOverrides = easyJobThemeOverrides;

const locale = computed<Locale>({
  get: () => settings.value.language,
  set: (value) => {
    settings.value.language = value;
  },
});
const { t } = createI18n(locale);

const parsedProfile = computed(() => {
  try {
    return candidateProfileSchema.safeParse(JSON.parse(profileJson.value));
  } catch {
    return { success: false } as const;
  }
});

const profileSummary = computed(() => {
  if (!parsedProfile.value.success) return { name: '-', work: 0, skills: 0, projects: 0 };
  const profile = parsedProfile.value.data;
  return {
    name: profile.basics.fullName || profile.basics.preferredName || '-',
    work: profile.work.length,
    skills: profile.skills.length,
    projects: profile.projects.length,
  };
});

const activeVariant = computed(() => resumeVariants.value.find((variant) => variant.id === activeVariantId.value));
const modelOptions = [
  { label: 'deepseek-v4-flash', value: 'deepseek-v4-flash' },
  { label: 'deepseek-v4-pro', value: 'deepseek-v4-pro' },
  { label: 'deepseek-chat', value: 'deepseek-chat' },
  { label: 'deepseek-reasoner', value: 'deepseek-reasoner' },
];
const languageOptions = computed(() => [
  { label: t('common.chinese'), value: 'zh-CN' },
  { label: t('common.english'), value: 'en-US' },
]);
const variantOptions = computed(() => resumeVariants.value.map((variant) => ({
  label: variant.name,
  value: variant.id,
})));
const menuOptions = computed<MenuOption[]>(() => [
  { label: t('options.navApi'), key: 'api', icon: renderIcon(KeyRound) },
  { label: t('options.navResume'), key: 'resume', icon: renderIcon(UploadCloud) },
  { label: t('options.navProfile'), key: 'profile', icon: renderIcon(FileJson) },
  { label: t('options.navPrivacy'), key: 'privacy', icon: renderIcon(LockKeyhole) },
]);

function renderIcon(component: unknown) {
  return () => h(NIcon, null, { default: () => h(component as never) });
}

async function load() {
  settings.value = await getSettings();
  await loadVariants();
  const profile = activeVariant.value?.profile || await getCandidateProfile();
  profileJson.value = JSON.stringify(profile, null, 2);
}

async function loadVariants() {
  resumeVariants.value = await getResumeVariants();
  const active = await getActiveResumeVariant();
  activeVariantId.value = active?.id || resumeVariants.value[0]?.id || '';
}

async function saveAll() {
  error.value = '';
  status.value = '';
  try {
    const parsed = candidateProfileSchema.parse(JSON.parse(profileJson.value));
    await saveSettings(settings.value);

    const current = activeVariant.value;
    if (current) {
      const saved = await saveResumeVariant({ ...current, profile: parsed });
      activeVariantId.value = saved.id;
      await loadVariants();
    } else {
      await saveCandidateProfile(parsed);
      await loadVariants();
    }
    status.value = t('options.saveDone');
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  }
}

async function testApiConnection() {
  testingApi.value = true;
  error.value = '';
  status.value = '正在测试 DeepSeek API...';

  try {
    const result = await testDeepSeekConnection({ ...settings.value });
    status.value = `DeepSeek API 可用：${result.model} 返回 ${result.message}。`;
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
    status.value = '';
  } finally {
    testingApi.value = false;
  }
}

async function parseResume(file: File) {
  parsing.value = true;
  status.value = t('options.resumeExtracting', { name: file.name });
  error.value = '';

  try {
    const resumeText = await extractResumeText(file);
    status.value = `${t('options.resumeStructuring')}（已抽取 ${resumeText.length} 字符）`;
    const profile = await browser.runtime.sendMessage({
      type: 'PARSE_RESUME',
      resumeText,
      variantName: file.name.replace(/\.[^.]+$/, '') || undefined,
    } satisfies RuntimeMessage) as CandidateProfile;
    profileJson.value = JSON.stringify(profile, null, 2);
    await loadVariants();
    status.value = t('options.resumeDone');
    activeSection.value = 'profile';
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
    status.value = '';
  } finally {
    parsing.value = false;
    uploadFileList.value = [];
  }
}

function handleBeforeResumeUpload(data: { file: UploadFileInfo }) {
  const file = data.file.file;
  if (!file || parsing.value) return false;
  void parseResume(file);
  return false;
}

function resetProfile() {
  profileJson.value = JSON.stringify(emptyCandidateProfile(), null, 2);
  status.value = t('options.resetDone');
  error.value = '';
}

async function clearData() {
  await clearAllData();
  await load();
  status.value = t('options.clearDone');
  error.value = '';
}

async function selectVariant(variantId: string) {
  activeVariantId.value = variantId;
  const variant = resumeVariants.value.find((item) => item.id === variantId);
  if (variant) profileJson.value = JSON.stringify(variant.profile, null, 2);
}

async function createManualVariant() {
  error.value = '';
  try {
    const parsed = candidateProfileSchema.parse(JSON.parse(profileJson.value));
    const base = activeVariant.value;
    const now = new Date().toISOString();
    const variant = resumeVariantSchema.parse({
      id: crypto.randomUUID(),
      name: `${profileSummary.value.name === '-' ? '手动简历' : profileSummary.value.name} · 手动版本`,
      sourceType: 'manual',
      profile: parsed,
      createdAt: now,
      updatedAt: now,
      baseVariantId: base?.id,
    });
    const saved = await saveResumeVariant(variant);
    await loadVariants();
    activeVariantId.value = saved.id;
    status.value = '已创建新的手动简历版本。';
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  }
}

async function removeActiveVariant() {
  if (!activeVariant.value || activeVariant.value.sourceType === 'original') return;
  await deleteResumeVariant(activeVariant.value.id);
  await load();
  status.value = '已删除当前简历版本。';
}

function sourceTypeLabel(sourceType?: ResumeVariant['sourceType']) {
  if (sourceType === 'generated') return '投递版本';
  if (sourceType === 'manual') return '手动版本';
  return '原始简历';
}

function sourceTagType(sourceType?: ResumeVariant['sourceType']) {
  if (sourceType === 'generated') return 'success';
  if (sourceType === 'manual') return 'info';
  return 'default';
}

onMounted(load);
</script>

<template>
  <NConfigProvider :theme-overrides="themeOverrides">
    <main class="options-workspace pro-options">
      <NCard class="studio-hero apple-studio-hero" :bordered="false" embedded>
        <div class="studio-hero-inner">
          <div class="studio-hero-copy">
            <NThing>
              <template #avatar>
                <div class="brand-glyph studio-glyph">
                  <NIcon size="22"><Sparkles /></NIcon>
                </div>
              </template>
              <template #header>
                <span class="studio-kicker">EasyJob Studio</span>
              </template>
              <template #description>
                <h1>{{ t('options.title') }}</h1>
                <p>{{ t('options.subtitle') }}</p>
              </template>
            </NThing>
          </div>

          <div class="studio-toolbar">
            <NButtonGroup size="small" class="studio-language-switch">
              <NButton :type="locale === 'zh-CN' ? 'primary' : 'default'" tertiary @click="locale = 'zh-CN'">
                <template #icon>
                  <NIcon><Languages /></NIcon>
                </template>
                中文
              </NButton>
              <NButton :type="locale === 'en-US' ? 'primary' : 'default'" tertiary @click="locale = 'en-US'">EN</NButton>
            </NButtonGroup>
            <NButton type="primary" size="small" @click="saveAll">
              <template #icon>
                <NIcon><Save /></NIcon>
              </template>
              {{ t('common.save') }}
            </NButton>
          </div>
        </div>
      </NCard>

      <section class="studio-layout">
        <aside class="studio-sidebar">
          <NCard size="small" :bordered="false" embedded>
            <NMenu :value="activeSection" :options="menuOptions" @update:value="(key) => activeSection = key as SectionKey" />
          </NCard>

          <NCard size="small" :bordered="false" embedded>
            <NThing>
              <template #avatar>
                <NIcon size="20"><BriefcaseBusiness /></NIcon>
              </template>
              <template #header>{{ profileSummary.name }}</template>
              <template #description>
                <NTag size="small" round :type="sourceTagType(activeVariant?.sourceType)" :bordered="false">
                  {{ sourceTypeLabel(activeVariant?.sourceType) }}
                </NTag>
              </template>
            </NThing>
            <NDivider />
            <NGrid :cols="3" :x-gap="8">
              <NGi><NStatistic label="Work" :value="profileSummary.work" /></NGi>
              <NGi><NStatistic label="Skills" :value="profileSummary.skills" /></NGi>
              <NGi><NStatistic label="Projects" :value="profileSummary.projects" /></NGi>
            </NGrid>
          </NCard>

          <NCard size="small" :bordered="false" embedded>
            <NThing>
              <template #avatar>
                <NIcon size="18"><ListChecks /></NIcon>
              </template>
              <template #header>{{ t('options.quickStart') }}</template>
              <template #description>{{ t('options.quickStartCopy') }}</template>
            </NThing>
          </NCard>
        </aside>

        <section class="studio-main">
          <NSpace vertical :size="12">
            <NAlert v-if="status" type="success" :show-icon="false">{{ status }}</NAlert>
            <NAlert v-if="error" type="error" :show-icon="false">{{ error }}</NAlert>

            <NCard v-show="activeSection === 'api'" class="surface-section" :bordered="false" embedded>
              <NThing>
                <template #avatar>
                  <NIcon size="22"><KeyRound /></NIcon>
                </template>
                <template #header>{{ t('options.apiTitle') }}</template>
                <template #description>{{ t('options.apiCopy') }}</template>
              </NThing>
              <NDivider />
              <NForm label-placement="top">
                <NGrid :cols="2" :x-gap="16" :y-gap="4" responsive="screen">
                  <NGi>
                    <NFormItem :label="t('options.apiKey')">
                      <NInput v-model:value="settings.apiKey" type="password" show-password-on="mousedown" autocomplete="off" placeholder="sk-..." />
                    </NFormItem>
                  </NGi>
                  <NGi>
                    <NFormItem :label="t('options.apiBase')">
                      <NInput v-model:value="settings.apiBaseUrl" type="text" />
                    </NFormItem>
                  </NGi>
                  <NGi>
                    <NFormItem :label="t('options.model')">
                      <NSelect v-model:value="settings.model" :options="modelOptions" filterable tag />
                    </NFormItem>
                  </NGi>
                  <NGi>
                    <NFormItem :label="t('common.language')">
                      <NSelect v-model:value="settings.language" :options="languageOptions" />
                    </NFormItem>
                  </NGi>
                </NGrid>
              </NForm>
              <NFlex justify="end" align="center" :size="8">
                <NButton secondary :loading="testingApi" :disabled="testingApi" @click="testApiConnection">
                  <template #icon>
                    <NIcon><BadgeCheck /></NIcon>
                  </template>
                  测试 API 是否可用
                </NButton>
                <NButton type="primary" @click="saveAll">
                  <template #icon>
                    <NIcon><Save /></NIcon>
                  </template>
                  {{ t('common.save') }}
                </NButton>
              </NFlex>
              <NDivider />
              <NAlert type="info" :show-icon="false">{{ t('options.keyNotice') }}</NAlert>
            </NCard>

            <NCard v-show="activeSection === 'resume'" class="surface-section" :bordered="false" embedded>
              <NThing>
                <template #avatar>
                  <NIcon size="22"><UploadCloud /></NIcon>
                </template>
                <template #header>{{ t('options.resumeTitle') }}</template>
                <template #description>{{ t('options.resumeCopy') }}</template>
              </NThing>
              <NDivider />
              <NUpload
                v-model:file-list="uploadFileList"
                accept=".pdf,.docx,.txt,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                :max="1"
                :disabled="parsing"
                :default-upload="false"
                :show-file-list="false"
                @before-upload="handleBeforeResumeUpload"
              >
                <NUploadDragger class="resume-dropzone">
                  <NIcon size="42"><UploadCloud /></NIcon>
                  <strong>{{ parsing ? t('options.resumeParsing') : t('options.resumeFile') }}</strong>
                  <span>PDF / DOCX / TXT</span>
                </NUploadDragger>
              </NUpload>
            </NCard>

            <NCard v-show="activeSection === 'profile'" class="surface-section" :bordered="false" embedded>
              <NFlex justify="space-between" align="start" :wrap="false">
                <NThing>
                  <template #avatar>
                    <NIcon size="22"><FileJson /></NIcon>
                  </template>
                  <template #header>{{ t('options.profileTitle') }}</template>
                  <template #description>{{ t('options.profileCopy') }}</template>
                </NThing>
                <NFlex :size="8" align="center">
                  <NButton secondary @click="createManualVariant">
                    <template #icon>
                      <NIcon><FileText /></NIcon>
                    </template>
                    新建版本
                  </NButton>
                  <NButton secondary @click="resetProfile">{{ t('options.resetProfile') }}</NButton>
                  <NButton type="primary" @click="saveAll">
                    <template #icon>
                      <NIcon><Save /></NIcon>
                    </template>
                    {{ t('common.save') }}
                  </NButton>
                </NFlex>
              </NFlex>
              <NDivider />

              <NGrid :cols="3" :x-gap="12" :y-gap="12" responsive="screen">
                <NGi span="1">
                  <NCard size="small" class="variant-panel" embedded>
                    <NFlex vertical :size="12">
                      <NFormItem label="简历版本">
                        <NSelect v-model:value="activeVariantId" :options="variantOptions" @update:value="selectVariant" />
                      </NFormItem>
                      <NDescriptions size="small" label-placement="top" :column="1" bordered>
                        <NDescriptionsItem label="类型">{{ sourceTypeLabel(activeVariant?.sourceType) }}</NDescriptionsItem>
                        <NDescriptionsItem label="创建时间">{{ activeVariant?.createdAt ? new Date(activeVariant.createdAt).toLocaleString() : '-' }}</NDescriptionsItem>
                        <NDescriptionsItem label="更新时间">{{ activeVariant?.updatedAt ? new Date(activeVariant.updatedAt).toLocaleString() : '-' }}</NDescriptionsItem>
                      </NDescriptions>
                      <NPopconfirm :disabled="activeVariant?.sourceType === 'original'" @positive-click="removeActiveVariant">
                        <template #trigger>
                          <NButton block type="error" secondary :disabled="activeVariant?.sourceType === 'original'">
                            <template #icon>
                              <NIcon><Trash2 /></NIcon>
                            </template>
                            删除当前版本
                          </NButton>
                        </template>
                        删除后无法恢复，原始简历不会被删除。
                      </NPopconfirm>
                    </NFlex>
                  </NCard>
                </NGi>
                <NGi span="2">
                  <NFormItem :label="t('options.profileLabel')" :validation-status="parsedProfile.success ? undefined : 'error'" :feedback="parsedProfile.success ? undefined : 'JSON 格式或资料结构不正确'">
                    <NInput
                      v-model:value="profileJson"
                      type="textarea"
                      spellcheck="false"
                      :autosize="{ minRows: 24, maxRows: 34 }"
                      class="json-editor"
                    />
                  </NFormItem>
                </NGi>
              </NGrid>
            </NCard>

            <NCard v-show="activeSection === 'privacy'" class="surface-section" :bordered="false" embedded>
              <NThing>
                <template #avatar>
                  <NIcon size="22"><ShieldCheck /></NIcon>
                </template>
                <template #header>{{ t('options.privacyTitle') }}</template>
                <template #description>{{ t('options.privacyItems') }}</template>
              </NThing>
              <NDivider />
              <NGrid :cols="4" :x-gap="12" :y-gap="12" responsive="screen">
                <NGi>
                  <NCard embedded size="small">
                    <NThing>
                      <template #avatar><NIcon><Database /></NIcon></template>
                      <template #header>storage</template>
                      <template #description>Local settings and profile</template>
                    </NThing>
                  </NCard>
                </NGi>
                <NGi>
                  <NCard embedded size="small">
                    <NThing>
                      <template #avatar><NIcon><BadgeCheck /></NIcon></template>
                      <template #header>activeTab</template>
                      <template #description>Current page only</template>
                    </NThing>
                  </NCard>
                </NGi>
                <NGi>
                  <NCard embedded size="small">
                    <NThing>
                      <template #avatar><NIcon><LayoutDashboard /></NIcon></template>
                      <template #header>scripting</template>
                      <template #description>Scan and fill after click</template>
                    </NThing>
                  </NCard>
                </NGi>
                <NGi>
                  <NCard embedded size="small">
                    <NThing>
                      <template #avatar><NIcon><LockKeyhole /></NIcon></template>
                      <template #header>api.deepseek.com</template>
                      <template #description>AI parsing and planning</template>
                    </NThing>
                  </NCard>
                </NGi>
              </NGrid>
              <NDivider />
              <NPopconfirm @positive-click="clearData">
                <template #trigger>
                  <NButton type="error" secondary>
                    <template #icon>
                      <NIcon><Trash2 /></NIcon>
                    </template>
                    {{ t('options.clearData') }}
                  </NButton>
                </template>
                清除 API Key、简历资料、版本和字段记忆。
              </NPopconfirm>
            </NCard>
          </NSpace>
        </section>
      </section>
    </main>
  </NConfigProvider>
</template>
