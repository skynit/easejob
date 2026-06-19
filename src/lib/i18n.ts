import { computed, type Ref } from 'vue';

export type Locale = 'zh-CN' | 'en-US';

const dictionaries = {
  'zh-CN': {
    common: {
      appName: 'EasyJob',
      language: '语言',
      chinese: '中文',
      english: 'English',
      save: '保存',
      options: '设置',
      cancel: '取消',
      openOptions: '打开设置',
      loading: '处理中',
      confidence: '置信度',
      review: '需检查',
      ready: '可填写',
      warnings: '提醒',
      error: '错误',
      copied: '已复制',
      noData: '暂无数据',
    },
    popup: {
      subtitle: '智能简历填写助手',
      statusIdle: '准备就绪',
      statusScanning: '正在识别当前页面表单...',
      statusPlanning: '识别到 {count} 个字段，正在生成填写计划...',
      statusReady: '已生成 {count} 个字段的填写计划，请先预览。',
      statusFilling: '正在写入当前页面的可见字段...',
      statusApplied: '已填写 {count} 个字段，请回到网页人工核对后再提交。',
      primaryIdle: '分析当前页面',
      primaryLoading: '正在分析',
      fillOnce: '确认填写',
      rescan: '重新分析',
      pageSnapshot: '页面识别',
      fields: '字段',
      currentPage: '当前页面',
      workflowTitle: '操作流程',
      workflowScan: '扫描表单',
      workflowPlan: 'AI 生成计划',
      workflowFill: '确认后填写',
      safetyTitle: '安全边界',
      safetyCopy: '不会自动提交申请，不会绕过验证码，不会批量投递。文件上传字段会提示你手动处理。',
      previewTitle: '填写预览',
      previewEmpty: '点击分析后，这里会展示每个字段将被写入的内容。',
      needsReview: '建议人工确认',
      appliedTitle: '填写结果',
      failedCount: '{count} 个字段未能填写',
      setupHint: '首次使用请先在设置页保存 DeepSeek Key 和简历资料。',
    },
    options: {
      title: 'EasyJob 设置',
      subtitle: '本地资料、DeepSeek Key、双语界面和发布级隐私边界。',
      navApi: '模型',
      navResume: '简历',
      navProfile: '资料',
      navPrivacy: '隐私',
      apiTitle: 'DeepSeek 配置',
      apiCopy: '使用你自己的 API Key。项目没有后端，不会收集遥测。',
      apiKey: 'API Key',
      apiBase: 'API 地址',
      model: '模型',
      keyNotice: 'Key 保存在浏览器扩展本地存储中。扩展无法像后端服务一样完全隐藏用户自己的 Key。',
      resumeTitle: '上传并解析简历',
      resumeCopy: '支持 PDF、DOCX、TXT。文件先在本地抽取文本，然后仅在你上传时发送抽取文本给 DeepSeek 结构化。',
      resumeFile: '选择简历文件',
      resumeParsing: '正在解析简历...',
      resumeExtracting: '正在从 {name} 抽取文本...',
      resumeStructuring: '文本已抽取，正在让 DeepSeek 生成结构化资料...',
      resumeDone: '简历已解析并保存，请检查右侧资料。',
      profileTitle: '候选人资料',
      profileCopy: '这是生成填写计划的唯一资料源。可以直接编辑 JSON，也可以上传简历初始化后再修正。',
      profileLabel: 'Profile JSON',
      saveDone: '设置和资料已保存到本地。',
      resetProfile: '重置资料编辑器',
      resetDone: '资料编辑器已重置，点击保存后生效。',
      clearData: '清除本地数据',
      clearDone: 'EasyJob 本地数据已清除。',
      privacyTitle: '隐私与权限',
      privacyItems: '仅请求 storage、activeTab、scripting 和 DeepSeek API 域名权限；不自动提交；不读取账号密码；不做遥测。',
      quickStart: '使用顺序',
      quickStartCopy: '保存 Key → 上传或编辑简历 → 打开招聘表单 → 在弹窗中分析 → 预览后填写。',
    },
  },
  'en-US': {
    common: {
      appName: 'EasyJob',
      language: 'Language',
      chinese: '中文',
      english: 'English',
      save: 'Save',
      options: 'Options',
      cancel: 'Cancel',
      openOptions: 'Open Options',
      loading: 'Working',
      confidence: 'Confidence',
      review: 'Review',
      ready: 'Ready',
      warnings: 'Warnings',
      error: 'Error',
      copied: 'Copied',
      noData: 'No data',
    },
    popup: {
      subtitle: 'Resume autofill assistant',
      statusIdle: 'Ready',
      statusScanning: 'Scanning form fields on the current page...',
      statusPlanning: 'Found {count} fields. Generating a fill plan...',
      statusReady: 'Generated a plan for {count} fields. Review it first.',
      statusFilling: 'Filling visible fields on the current page...',
      statusApplied: 'Applied {count} fields. Review the page before submitting.',
      primaryIdle: 'Analyze page',
      primaryLoading: 'Analyzing',
      fillOnce: 'Fill once',
      rescan: 'Rescan',
      pageSnapshot: 'Page snapshot',
      fields: 'Fields',
      currentPage: 'Current page',
      workflowTitle: 'Workflow',
      workflowScan: 'Scan form',
      workflowPlan: 'AI plan',
      workflowFill: 'Confirm and fill',
      safetyTitle: 'Safety boundary',
      safetyCopy: 'EasyJob never submits applications, bypasses captchas, or runs batch applications. File uploads stay manual.',
      previewTitle: 'Fill preview',
      previewEmpty: 'Analyze a page to preview exactly what will be written.',
      needsReview: 'Needs review',
      appliedTitle: 'Fill result',
      failedCount: '{count} fields could not be filled',
      setupHint: 'For first use, save a DeepSeek key and candidate profile in Options.',
    },
    options: {
      title: 'EasyJob Options',
      subtitle: 'Local profile, DeepSeek key, bilingual UI, and store-ready privacy boundaries.',
      navApi: 'Model',
      navResume: 'Resume',
      navProfile: 'Profile',
      navPrivacy: 'Privacy',
      apiTitle: 'DeepSeek Configuration',
      apiCopy: 'Use your own API key. The project has no backend and no telemetry.',
      apiKey: 'API Key',
      apiBase: 'API Base URL',
      model: 'Model',
      keyNotice: 'The key is stored in browser local extension storage. An extension cannot hide a user-provided key as strongly as a backend service.',
      resumeTitle: 'Upload and Parse Resume',
      resumeCopy: 'Supports PDF, DOCX, and TXT. The file is read locally first; extracted text is sent to DeepSeek only when you upload.',
      resumeFile: 'Choose resume file',
      resumeParsing: 'Parsing resume...',
      resumeExtracting: 'Extracting text from {name}...',
      resumeStructuring: 'Text extracted. Asking DeepSeek to structure the resume...',
      resumeDone: 'Resume parsed and saved. Review the profile on the right.',
      profileTitle: 'Candidate Profile',
      profileCopy: 'This is the only source used to generate fill plans. Edit JSON directly or upload a resume first.',
      profileLabel: 'Profile JSON',
      saveDone: 'Settings and profile saved locally.',
      resetProfile: 'Reset profile editor',
      resetDone: 'Profile editor reset. Save to persist it.',
      clearData: 'Clear local data',
      clearDone: 'All local EasyJob data was cleared.',
      privacyTitle: 'Privacy and Permissions',
      privacyItems: 'Only storage, activeTab, scripting, and DeepSeek API host permissions are requested; no auto-submit, no credential reading, no telemetry.',
      quickStart: 'Quick start',
      quickStartCopy: 'Save key → upload or edit resume → open a job form → analyze in popup → preview and fill.',
    },
  },
} as const;

type Dictionary = typeof dictionaries['zh-CN'];
type DotPrefix<TPrefix extends string, TKey extends string> = `${TPrefix}.${TKey}`;
type NestedKeys<T, TPrefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string
    ? TPrefix extends '' ? K : DotPrefix<TPrefix, K>
    : NestedKeys<T[K], TPrefix extends '' ? K : DotPrefix<TPrefix, K>>
}[keyof T & string];

export type I18nKey = NestedKeys<Dictionary>;

export function createI18n(locale: Ref<Locale>) {
  const t = (key: I18nKey, params: Record<string, string | number> = {}) => {
    const value = key.split('.').reduce<unknown>((current, part) => {
      if (current && typeof current === 'object') return (current as Record<string, unknown>)[part];
      return undefined;
    }, dictionaries[locale.value]);

    const template = typeof value === 'string' ? value : key;
    return Object.entries(params).reduce((text, [name, replacement]) => {
      return text.replace(new RegExp(`\\{${name}\\}`, 'g'), String(replacement));
    }, template);
  };

  const languageLabel = computed(() => locale.value === 'zh-CN' ? dictionaries['zh-CN'].common.chinese : dictionaries['en-US'].common.english);

  return { t, languageLabel };
}
