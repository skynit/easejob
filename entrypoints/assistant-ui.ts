export default defineUnlistedScript({
  async main() {
    const [{ createApp, defineComponent, h, ref, watchEffect }, icons, naive, themeModule, assistantModule] = await Promise.all([
      import('vue'),
      import('@lucide/vue'),
      import('naive-ui'),
      import('../src/lib/ui-theme'),
      import('../src/content/assistant-injector'),
    ]);
    const { browser } = await import('wxt/browser');

    const HOST_ID = 'easyjob-floating-assistant';
    const existing = document.getElementById(HOST_ID);
    if (existing) {
      existing.remove();
      return;
    }

    const host = document.createElement('div');
    host.id = HOST_ID;
    document.documentElement.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const mountPoint = document.createElement('div');
    const style = document.createElement('style');
    style.textContent = assistantCss();
    shadow.append(style, mountPoint);

    const {
      BadgeCheck,
      BrainCircuit,
      CheckCircle2,
      ChevronDown,
      ChevronUp,
      Copy,
      Database,
      Download,
      FileScan,
      Save,
      Trash2,
      Upload,
      RotateCcw,
      WandSparkles,
    } = icons;
    const {
      NAlert,
      NButton,
      NCard,
      NConfigProvider,
      NEmpty,
      NFlex,
      NIcon,
      NInput,
      NScrollbar,
      NSpace,
      NTag,
    } = naive;
    const { easyJobThemeOverrides } = themeModule;
    const { createAssistantController, planValueToText } = assistantModule;

    const AssistantRoot = defineComponent({
      setup() {
        const version = ref(0);
        const controller = createAssistantController(() => {
          version.value += 1;
        }, browser.runtime);
        const minimized = ref(false);
        const fieldPanelOpen = ref(false);
        const memoryFilter = ref<'current' | 'domain' | 'all'>('current');
        const jsonText = ref('');

        watchEffect(() => {
          void version.value;
        });

        function close() {
          host.remove();
        }

        function toggle() {
          minimized.value = !minimized.value;
        }

        function statusTone() {
          if (controller.busy) return 'warning';
          if (controller.planDirty) return 'warning';
          if (controller.plan) return 'success';
          return 'info';
        }

        function statusText() {
          if (controller.busy) return '处理中';
          if (controller.planDirty) return '需重新生成';
          if (controller.plan) return '计划已应用';
          return '待扫描';
        }

        function contextStatusText() {
          if (controller.planDirty) return '已变更';
          if (controller.plan) return '已应用';
          return '待应用';
        }

        function contextTagType() {
          if (controller.planDirty) return 'warning';
          if (controller.plan) return 'success';
          return 'info';
        }

        function contextSubtitle() {
          const domain = controller.jobContext.domain || location.hostname;
          if (!controller.contextAppliedAt) return domain;
          return `${domain} · 上次生成 ${new Date(controller.contextAppliedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
        }

        function findMemoryMatch(fieldId: string) {
          return controller.data.memoryMatches.find((match) => match.fieldId === fieldId);
        }

        function memoryMatchCount() {
          if (!controller.plan) return 0;
          return controller.plan.items.filter((item) => findMemoryMatch(item.fieldId)).length;
        }

        function reviewCount() {
          return controller.plan?.items.filter((item) => item.needsReview).length || 0;
        }

        function fieldSnapshotFor(item: { fieldId: string; selector: string }) {
          return controller.snapshot?.fields.find((field) => field.id === item.fieldId || field.selector === item.selector);
        }

        function humanizeFieldName(name?: string) {
          if (!name) return undefined;
          return name
            .replace(/[_-]+/g, ' ')
            .replace(/([a-z])([A-Z])/g, '$1 $2')
            .trim();
        }

        function conciseText(text?: string) {
          if (!text) return undefined;
          const first = text.split(/[|｜]/)[0]?.trim() || text.trim();
          if (!first) return undefined;
          return first.length > 64 ? `${first.slice(0, 64)}...` : first;
        }

        function readableLabel(label?: string) {
          if (!label || /[>#:[\]]|nth-of-type|^\./.test(label)) return undefined;
          return label;
        }

        function planItemTitle(item: { fieldId: string; selector: string; label?: string }) {
          const field = fieldSnapshotFor(item);
          return field?.label
            || field?.ariaLabel
            || field?.placeholder
            || humanizeFieldName(field?.name)
            || conciseText(field?.nearbyText)
            || readableLabel(item.label)
            || `字段 ${item.fieldId.replace(/^field-/, '')}`;
        }

        function planItemSubtitle(item: { fieldId: string; selector: string; kind: string }) {
          const field = fieldSnapshotFor(item);
          return [
            item.fieldId,
            field?.kind || item.kind,
            field?.name ? `name: ${field.name}` : undefined,
          ].filter(Boolean).join(' · ');
        }

        function planItemLocator(item: { fieldId: string; selector: string }) {
          return `${item.fieldId} · ${item.selector}`;
        }

        function valueToText(value: string | boolean | string[] | undefined) {
          if (Array.isArray(value)) return value.join(', ');
          if (typeof value === 'boolean') return value ? 'true' : 'false';
          return value ?? '';
        }

        function textToMemoryValue(text: string, previous: string | boolean | string[]) {
          if (typeof previous === 'boolean') return /^(true|yes|1|on|是|启用)$/i.test(text.trim());
          if (Array.isArray(previous)) return text.split(',').map((part) => part.trim()).filter(Boolean);
          return text;
        }

        function currentJobContextKey() {
          return [
            controller.jobContext.domain,
            controller.jobContext.companyName || '',
            controller.jobContext.jobTitle || '',
          ].map((part) => part.trim().toLowerCase()).join('|');
        }

        async function copyText(text: string) {
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return;
          }

          const textarea = document.createElement('textarea');
          textarea.value = text;
          textarea.setAttribute('readonly', 'true');
          textarea.style.position = 'fixed';
          textarea.style.left = '-9999px';
          textarea.style.top = '0';
          document.body.appendChild(textarea);
          textarea.select();
          const copied = document.execCommand('copy');
          textarea.remove();
          if (!copied) throw new Error('Clipboard copy failed.');
        }

        function formatPlanForCopy() {
          if (!controller.plan) return '';
          const lines = [
            'EasyJob 填写计划',
            `页面：${controller.plan.url || controller.snapshot?.url || location.href}`,
            `岗位：${controller.jobContext.companyName || '未填写'} / ${controller.jobContext.jobTitle || '未填写'}`,
            `简历版本：${controller.selectedVariantName || controller.selectedVariantId || '未选择'}`,
            `生成时间：${controller.plan.generatedAt}`,
            '',
            ...controller.plan.items.flatMap((item, index) => [
              `${index + 1}. ${planItemTitle(item)}`,
              `   字段：${planItemTitle(item)}`,
              `   类型：${item.kind}`,
              `   值：${planValueToText(item)}`,
              `   置信度：${Math.round(item.confidence * 100)}%${item.needsReview ? '（需确认）' : ''}`,
              `   来源：${item.source}`,
              `   定位：${planItemLocator(item)}`,
              item.reason ? `   说明：${item.reason}` : '',
              '',
            ].filter(Boolean)),
            controller.plan.warnings.length ? '警告：' : '',
            ...controller.plan.warnings.map((warning) => `- ${warning}`),
          ];
          return lines.filter((line, index) => line !== '' || lines[index - 1] !== '').join('\n').trim();
        }

        async function copyPlan() {
          if (!controller.plan) return;
          try {
            await copyText(formatPlanForCopy());
            controller.message = `已复制 ${controller.plan.items.length} 个填写计划项`;
          } catch (error) {
            controller.message = error instanceof Error ? `复制失败：${error.message}` : '复制失败，请手动选择内容复制';
          } finally {
            version.value += 1;
          }
        }

        async function openFieldPanel() {
          fieldPanelOpen.value = true;
          try {
            const data = await controller.loadFieldMappingData();
            jsonText.value = JSON.stringify(data.exportJson, null, 2);
          } catch (error) {
            controller.message = error instanceof Error ? `加载字段映射失败：${error.message}` : '加载字段映射失败';
          } finally {
            version.value += 1;
          }
        }

        async function saveMemoryTable() {
          const memories = controller.data.mappingData?.memories || [];
          try {
            const data = await controller.saveFieldMemoryTable(memories);
            jsonText.value = JSON.stringify(data.exportJson, null, 2);
            controller.message = `已保存 ${data.memories.length} 条长期记忆`;
          } catch (error) {
            controller.message = error instanceof Error ? `保存长期记忆失败：${error.message}` : '保存长期记忆失败';
          } finally {
            version.value += 1;
          }
        }

        function updateMemory(memoryId: string, patch: Record<string, unknown>) {
          const data = controller.data.mappingData;
          if (!data) return;
          data.memories = data.memories.map((memory) => memory.id === memoryId ? {
            ...memory,
            ...patch,
            updatedAt: new Date().toISOString(),
          } : memory);
          data.exportJson = {
            schemaVersion: 1,
            exportedAt: new Date().toISOString(),
            memories: data.memories,
          };
          jsonText.value = JSON.stringify(data.exportJson, null, 2);
          version.value += 1;
        }

        function deleteMemory(memoryId: string) {
          const data = controller.data.mappingData;
          if (!data) return;
          data.memories = data.memories.filter((memory) => memory.id !== memoryId);
          data.exportJson = {
            schemaVersion: 1,
            exportedAt: new Date().toISOString(),
            memories: data.memories,
          };
          jsonText.value = JSON.stringify(data.exportJson, null, 2);
          version.value += 1;
        }

        function clearMemoriesInView() {
          const data = controller.data.mappingData;
          if (!data) return;
          const visibleIds = new Set(filteredMemories().map((memory) => memory.id));
          data.memories = data.memories.filter((memory) => !visibleIds.has(memory.id));
          data.exportJson = {
            schemaVersion: 1,
            exportedAt: new Date().toISOString(),
            memories: data.memories,
          };
          jsonText.value = JSON.stringify(data.exportJson, null, 2);
          version.value += 1;
        }

        async function copyMemoryJson() {
          const data = controller.data.mappingData;
          if (!data) return;
          const text = jsonText.value || JSON.stringify(data.exportJson, null, 2);
          try {
            await copyText(text);
            controller.message = '已复制长期记忆 JSON';
          } catch (error) {
            controller.message = error instanceof Error ? `复制 JSON 失败：${error.message}` : '复制 JSON 失败';
          } finally {
            version.value += 1;
          }
        }

        function downloadMemoryJson() {
          const data = controller.data.mappingData;
          if (!data) return;
          const text = jsonText.value || JSON.stringify(data.exportJson, null, 2);
          const blob = new Blob([text], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `easyjob-field-memory-${new Date().toISOString().slice(0, 10)}.json`;
          document.body.appendChild(link);
          link.click();
          link.remove();
          URL.revokeObjectURL(url);
        }

        async function importMemoryJsonFromText() {
          try {
            const data = await controller.importFieldMemoryJson(JSON.parse(jsonText.value || '{}'), 'merge');
            jsonText.value = JSON.stringify(data.exportJson, null, 2);
            controller.message = `已导入长期记忆，共 ${data.memories.length} 条`;
          } catch (error) {
            controller.message = error instanceof Error ? `导入失败：${error.message}` : '导入失败，请检查 JSON';
          } finally {
            version.value += 1;
          }
        }

        function chooseMemoryJsonFile() {
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = 'application/json,.json';
          input.onchange = () => {
            const file = input.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
              jsonText.value = String(reader.result || '');
              void importMemoryJsonFromText();
            };
            reader.readAsText(file);
          };
          input.click();
        }

        function filteredMemories() {
          const memories = controller.data.mappingData?.memories || [];
          if (memoryFilter.value === 'all') return memories;
          if (memoryFilter.value === 'domain') return memories.filter((memory) => memory.domain === controller.jobContext.domain);
          const key = currentJobContextKey();
          return memories.filter((memory) => memory.domain === controller.jobContext.domain && memory.jobContextKey === key);
        }

        function activeVariantType() {
          return controller.data.variants.find((variant) => variant.id === controller.selectedVariantId)?.sourceType;
        }

        function variantTagType(sourceType?: string) {
          if (sourceType === 'generated') return 'success';
          if (sourceType === 'manual') return 'info';
          return 'default';
        }

        function sectionHeader(title: string, subtitle: string, extra?: ReturnType<typeof h> | null) {
          return h('div', { class: 'ej-section-head' }, [
            h('div', { class: 'ej-section-copy' }, [
              h('strong', title),
              h('span', subtitle),
            ]),
            extra,
          ]);
        }

        function renderToolbar() {
          return h('header', { class: 'ej-toolbar' }, [
            h('div', { class: 'ej-title-group' }, [
              h('div', { class: 'ej-brand' }, [h(NIcon, { size: 18 }, { default: () => h(WandSparkles) })]),
              h('div', { class: 'ej-title-copy' }, [
                h('strong', 'EasyJob 方舟'),
                h('span', controller.selectedVariantName || '页面内投递助手'),
              ]),
            ]),
            h(NFlex, { align: 'center', size: 6, wrap: false }, {
              default: () => [
                h(NTag, { round: true, type: statusTone(), bordered: false, size: 'small' }, { default: statusText }),
                h(NButton, {
                  quaternary: true,
                  circle: true,
                  size: 'small',
                  onClick: toggle,
                }, {
                  icon: () => h(NIcon, null, { default: () => h(minimized.value ? ChevronUp : ChevronDown) }),
                }),
                h(NButton, {
                  quaternary: true,
                  circle: true,
                  size: 'small',
                  onClick: close,
                }, { default: () => '×' }),
              ],
            }),
          ]);
        }

        function renderActions() {
          return h('div', { class: 'ej-actions' }, [
            h(NButton, {
              secondary: true,
              disabled: controller.busy,
              onClick: () => void controller.scan(),
            }, {
              icon: () => h(NIcon, null, { default: () => h(FileScan) }),
              default: () => '扫描当前页',
            }),
            h(NButton, {
              type: controller.planDirty || !controller.plan ? 'primary' : 'default',
              secondary: Boolean(controller.plan && !controller.planDirty),
              disabled: controller.busy,
              onClick: () => void controller.generate(),
            }, {
              icon: () => h(NIcon, null, { default: () => h(controller.plan ? RotateCcw : BrainCircuit) }),
              default: () => controller.plan ? '重新生成计划' : '生成计划',
            }),
            h(NButton, {
              type: 'primary',
              disabled: controller.busy || !controller.plan || controller.planDirty,
              onClick: () => void controller.apply(),
            }, {
              icon: () => h(NIcon, null, { default: () => h(CheckCircle2) }),
              default: () => '记忆并填写',
            }),
          ]);
        }

        function renderContextCard() {
          return h(NCard, { class: 'ej-card', bordered: false, embedded: true }, {
            default: () => h(NSpace, { vertical: true, size: 10 }, {
              default: () => [
                sectionHeader(
                  '岗位上下文',
                  contextSubtitle(),
                  h(NTag, { round: true, type: contextTagType(), bordered: false, size: 'small' }, {
                    default: () => contextStatusText(),
                  }),
                ),
                h('div', { class: 'ej-context-grid' }, [
                  h(NInput, {
                    value: controller.jobContext.companyName || '',
                    placeholder: '公司名',
                    size: 'small',
                    onUpdateValue: (value: string) => controller.updateJobField('companyName', value),
                  }),
                  h(NInput, {
                    value: controller.jobContext.jobTitle || '',
                    placeholder: '岗位名',
                    size: 'small',
                    onUpdateValue: (value: string) => controller.updateJobField('jobTitle', value),
                  }),
                ]),
                h(NInput, {
                  value: controller.jobContext.jobDescription || '',
                  type: 'textarea',
                  size: 'small',
                  autosize: { minRows: 3, maxRows: 5 },
                  placeholder: '粘贴 JD / 岗位要求 / 备注',
                  onUpdateValue: (value: string) => controller.updateJobField('jobDescription', value),
                }),
                h('div', { class: 'ej-context-hints' }, [
                  h('span', '用于生成计划'),
                  h('span', '开放题回答'),
                  h('span', '投递版本'),
                  h('span', '记忆匹配'),
                ]),
              ],
            }),
          });
        }

        function renderVersionCard() {
          return h(NCard, { class: 'ej-card', bordered: false, embedded: true }, {
            default: () => h(NSpace, { vertical: true, size: 10 }, {
              default: () => [
                sectionHeader(
                  '简历版本',
                  controller.selectedVariantName || '请选择用于生成计划的版本',
                  h(NTag, { round: true, type: variantTagType(activeVariantType()), bordered: false, size: 'small' }, {
                    default: () => activeVariantType() || '未选择',
                  }),
                ),
                controller.data.variants.length
                  ? h('div', { class: 'ej-version-list' }, controller.data.variants.map((variant) => {
                      const active = controller.selectedVariantId === variant.id;
                      return h('button', {
                        key: variant.id,
                        type: 'button',
                        class: ['ej-version-button', active ? 'active' : ''],
                        onClick: () => controller.updateVariant(variant.id),
                      }, [
                        h('span', { class: 'ej-version-main' }, [
                          h('strong', variant.name),
                          h('small', variant.jobContext?.jobTitle || (variant.baseVariantId ? '投递/手动版本' : '原始资料')),
                        ]),
                        h('span', { class: ['ej-version-check', active ? 'active' : ''] }, active ? '已选' : '选择'),
                      ]);
                    }))
                  : h(NEmpty, { description: '尚未创建简历版本，请先到设置页上传简历' }),
                h(NFlex, { size: 8, wrap: true }, {
                  default: () => [
                    h(NButton, {
                      secondary: true,
                      disabled: controller.busy || !controller.selectedVariantId,
                      onClick: () => void controller.optimize(),
                    }, {
                      icon: () => h(NIcon, null, { default: () => h(BadgeCheck) }),
                      default: () => '生成投递版本',
                    }),
                  ],
                }),
              ],
            }),
          });
        }

        function renderPlanCard() {
          const planActions = h('div', { class: 'ej-plan-head-actions' }, [
            controller.planDirty ? h(NTag, { round: true, type: 'warning', bordered: false, size: 'small' }, { default: () => '计划过期' }) : null,
            h(NButton, {
              secondary: true,
              size: 'tiny',
              disabled: controller.busy,
              onClick: () => void openFieldPanel(),
            }, {
              icon: () => h(NIcon, null, { default: () => h(Database) }),
              default: () => '查看字段',
            }),
            controller.plan ? h(NButton, {
              secondary: true,
              size: 'tiny',
              disabled: controller.busy,
              onClick: () => void copyPlan(),
            }, {
              icon: () => h(NIcon, null, { default: () => h(Copy) }),
              default: () => '复制',
            }) : null,
          ]);

          return h(NCard, { class: 'ej-card ej-plan-card', bordered: false, embedded: true }, {
            default: () => h(NSpace, { vertical: true, size: 10 }, {
              default: () => [
                sectionHeader(
                  '填写计划预览',
                  controller.snapshot ? `${controller.snapshot.fields.length} 个页面字段，${controller.plan?.items.length || 0} 个可填写项` : '扫描后可生成字段计划',
                  planActions,
                ),
                h('div', { class: 'ej-plan-metrics' }, [
                  h('span', [
                    h('strong', String(controller.plan?.items.length || 0)),
                    h('small', '计划项'),
                  ]),
                  h('span', [
                    h('strong', String(reviewCount())),
                    h('small', '需确认'),
                  ]),
                  h('span', [
                    h('strong', String(memoryMatchCount())),
                    h('small', '记忆命中'),
                  ]),
                ]),
                controller.plan
                  ? h(NScrollbar, { style: 'max-height: 360px' }, {
                      default: () => h('div', { class: 'ej-field-list' },
                        controller.plan!.items.map((item, index) => {
                          const memoryMatch = findMemoryMatch(item.fieldId);
                          const confidence = Math.max(0, Math.min(100, Math.round(item.confidence * 100)));
                          return h('section', {
                            key: `${item.fieldId}-${item.selector}`,
                            class: ['ej-field-card', item.needsReview ? 'review' : '', memoryMatch ? 'memory' : ''],
                          }, [
                            h('div', { class: 'ej-field-head' }, [
                              h('span', { class: 'ej-field-index' }, String(index + 1).padStart(2, '0')),
                              h('div', { class: 'ej-field-copy' }, [
                                h('strong', planItemTitle(item)),
                                h('small', planItemSubtitle(item)),
                              ]),
                              h('div', { class: 'ej-field-tags' }, [
                                memoryMatch ? h(NTag, { size: 'small', round: true, type: 'info', bordered: false }, { default: () => '记忆' }) : null,
                                item.needsReview ? h(NTag, { size: 'small', round: true, type: 'warning', bordered: false }, { default: () => '需确认' }) : null,
                              ]),
                            ]),
                            h(NInput, {
                              value: planValueToText(item),
                              type: 'textarea',
                              size: 'small',
                              autosize: { minRows: 1, maxRows: 4 },
                              placeholder: '待填写内容',
                              onUpdateValue: (value: string) => controller.updatePlanValue(index, value),
                            }),
                            h('div', { class: 'ej-confidence-row' }, [
                              h('span', { class: 'ej-confidence-label' }, `置信度 ${confidence}%`),
                              h('span', { class: 'ej-confidence-track' }, [
                                h('i', { style: `width:${confidence}%` }),
                              ]),
                            ]),
                            h('div', { class: 'ej-field-foot' }, [
                              h('span', { class: 'ej-meta' }, item.source),
                              h('span', { class: 'ej-locator' }, planItemLocator(item)),
                              item.reason ? h('small', { class: 'ej-reason' }, item.reason) : null,
                            ]),
                          ]);
                        })),
                    })
                  : h(NEmpty, { description: controller.snapshot ? '点击“生成计划”创建填写预览' : '点击“扫描当前页”开始识别表单' }),
              ],
            }),
          });
        }

        function renderFieldPanel() {
          if (!fieldPanelOpen.value) return null;
          const data = controller.data.mappingData;
          return h('div', { class: 'ej-panel-backdrop' }, [
            h('aside', { class: 'ej-field-panel' }, [
              h('header', { class: 'ej-field-panel-head' }, [
                h('div', [
                  h('strong', '字段映射与长期记忆'),
                  h('span', data ? `${data.rows.length} 个当前字段 · ${data.memories.length} 条长期记忆` : '正在加载字段数据'),
                ]),
                h(NButton, { quaternary: true, circle: true, size: 'small', onClick: () => { fieldPanelOpen.value = false; } }, { default: () => '×' }),
              ]),
              h(NScrollbar, { class: 'ej-field-panel-scroll' }, {
                default: () => h('div', { class: 'ej-field-panel-body' }, [
                  renderCurrentFieldSection(),
                  renderMemoryTableSection(),
                  renderJsonSection(),
                ]),
              }),
            ]),
          ]);
        }

        function renderCurrentFieldSection() {
          const rows = controller.data.mappingData?.rows || [];
          return h('section', { class: 'ej-panel-section' }, [
            h('div', { class: 'ej-panel-section-head' }, [
              h('strong', '当前字段'),
              h('span', '扫描字段、计划值和记忆命中'),
            ]),
            rows.length
              ? h('div', { class: 'ej-mapping-list' }, rows.map((row) => h('article', { class: ['ej-mapping-row', row.memory ? 'hit' : ''] }, [
                  h('div', { class: 'ej-mapping-main' }, [
                    h('strong', row.fieldLabel),
                    h('small', `${row.fieldId} · ${row.kind}`),
                  ]),
                  h('div', { class: 'ej-mapping-values' }, [
                    h('span', ['计划：', h('b', valueToText(row.planValue) || '空')]),
                    h('span', ['当前：', h('b', valueToText(row.currentValue) || '空')]),
                  ]),
                  h('div', { class: 'ej-mapping-tags' }, [
                    row.memory ? h(NTag, { size: 'small', round: true, type: 'info', bordered: false }, { default: () => '命中记忆' }) : null,
                    row.needsReview ? h(NTag, { size: 'small', round: true, type: 'warning', bordered: false }, { default: () => '需确认' }) : null,
                    typeof row.confidence === 'number' ? h(NTag, { size: 'small', round: true, bordered: false }, { default: () => `${Math.round((row.confidence ?? 0) * 100)}%` }) : null,
                  ]),
                  h('small', { class: 'ej-mapping-locator' }, row.selector),
                ])))
              : h(NEmpty, { description: '扫描当前页后可查看字段映射' }),
          ]);
        }

        function renderMemoryTableSection() {
          const memories = filteredMemories();
          return h('section', { class: 'ej-panel-section' }, [
            h('div', { class: 'ej-panel-section-head' }, [
              h('div', [
                h('strong', '长期记忆'),
                h('span', '可编辑字段语义、名称、值、置信度和启用状态'),
              ]),
              h('div', { class: 'ej-filter-group' }, [
                ...[
                  ['current', '当前岗位'],
                  ['domain', '当前网站'],
                  ['all', '全部'],
                ].map(([key, label]) => h('button', {
                  type: 'button',
                  class: ['ej-filter-button', memoryFilter.value === key ? 'active' : ''],
                  onClick: () => { memoryFilter.value = key as 'current' | 'domain' | 'all'; },
                }, label)),
              ]),
            ]),
            h('div', { class: 'ej-memory-actions' }, [
              h(NButton, { size: 'tiny', type: 'primary', secondary: true, onClick: () => void saveMemoryTable() }, {
                icon: () => h(NIcon, null, { default: () => h(Save) }),
                default: () => '保存表格',
              }),
              h(NButton, { size: 'tiny', secondary: true, disabled: memories.length === 0, onClick: clearMemoriesInView }, {
                icon: () => h(NIcon, null, { default: () => h(Trash2) }),
                default: () => '清空当前视图',
              }),
            ]),
            memories.length
              ? h('div', { class: 'ej-memory-table' }, memories.map((memory) => h('article', { class: ['ej-memory-row', memory.disabled ? 'disabled' : ''] }, [
                  h('div', { class: 'ej-memory-row-top' }, [
                    h('strong', memory.fieldLabel || memory.fieldSemantic),
                    h('label', { class: 'ej-memory-toggle' }, [
                      h('input', {
                        type: 'checkbox',
                        checked: !memory.disabled,
                        onChange: (event: Event) => updateMemory(memory.id, { disabled: !(event.target as HTMLInputElement).checked }),
                      }),
                      h('span', memory.disabled ? '禁用' : '启用'),
                    ]),
                  ]),
                  h('div', { class: 'ej-memory-grid' }, [
                    h(NInput, { value: memory.fieldSemantic, size: 'small', placeholder: '字段语义', onUpdateValue: (value: string) => updateMemory(memory.id, { fieldSemantic: value }) }),
                    h(NInput, { value: memory.fieldLabel || '', size: 'small', placeholder: '字段名', onUpdateValue: (value: string) => updateMemory(memory.id, { fieldLabel: value }) }),
                    h(NInput, { value: valueToText(memory.value), size: 'small', placeholder: '记忆值', onUpdateValue: (value: string) => updateMemory(memory.id, { value: textToMemoryValue(value, memory.value) }) }),
                    h(NInput, { value: String(Math.round(memory.confidence * 100)), size: 'small', placeholder: '置信度%', onUpdateValue: (value: string) => updateMemory(memory.id, { confidence: Math.max(0, Math.min(1, Number(value) / 100 || 0)) }) }),
                  ]),
                  h('div', { class: 'ej-memory-meta' }, [
                    h('span', `${memory.domain} · ${memory.jobContext?.jobTitle || memory.jobContextKey}`),
                    h('span', `使用 ${memory.usageCount} 次`),
                    h(NButton, { size: 'tiny', quaternary: true, onClick: () => deleteMemory(memory.id) }, { default: () => '删除' }),
                  ]),
                ])))
              : h(NEmpty, { description: '当前筛选下没有长期记忆' }),
          ]);
        }

        function renderJsonSection() {
          return h('section', { class: 'ej-panel-section' }, [
            h('div', { class: 'ej-panel-section-head' }, [
              h('div', [
                h('strong', 'JSON'),
                h('span', '导出、导入或复制长期记忆文件'),
              ]),
              h('div', { class: 'ej-memory-actions' }, [
                h(NButton, { size: 'tiny', secondary: true, onClick: downloadMemoryJson }, {
                  icon: () => h(NIcon, null, { default: () => h(Download) }),
                  default: () => '导出',
                }),
                h(NButton, { size: 'tiny', secondary: true, onClick: chooseMemoryJsonFile }, {
                  icon: () => h(NIcon, null, { default: () => h(Upload) }),
                  default: () => '选择文件',
                }),
                h(NButton, { size: 'tiny', secondary: true, onClick: () => void copyMemoryJson() }, {
                  icon: () => h(NIcon, null, { default: () => h(Copy) }),
                  default: () => '复制',
                }),
              ]),
            ]),
            h(NInput, {
              value: jsonText.value,
              type: 'textarea',
              size: 'small',
              autosize: { minRows: 6, maxRows: 10 },
              placeholder: '长期记忆 JSON',
              onUpdateValue: (value: string) => { jsonText.value = value; },
            }),
            h(NButton, { type: 'primary', secondary: true, size: 'small', onClick: () => void importMemoryJsonFromText() }, { default: () => '导入文本中的 JSON' }),
          ]);
        }

        return () => {
          void version.value;
          return h(NConfigProvider, { themeOverrides: easyJobThemeOverrides, styleMountTarget: shadow }, {
            default: () => h('section', { class: ['ej-shell', minimized.value ? 'minimized' : ''] }, [
              renderToolbar(),
              minimized.value ? null : h('div', { class: 'ej-body' }, [
                renderActions(),
                h(NAlert, { type: statusTone(), showIcon: false, class: 'ej-message' }, { default: () => controller.message }),
                h(NScrollbar, { class: 'ej-scroll' }, {
                  default: () => h('div', { class: 'ej-stack' }, [
                    renderPlanCard(),
                    renderContextCard(),
                    renderVersionCard(),
                  ]),
                }),
                renderFieldPanel(),
              ]),
            ]),
          });
        };
      },
    });

    createApp(AssistantRoot).mount(mountPoint);
  },
});

function assistantCss(): string {
  return `
    :host{
      all:initial;
      --ej-ink:#1d1d1f;
      --ej-ink-2:#3a3a3c;
      --ej-muted:#70777a;
      --ej-line:rgba(29,29,31,.12);
      --ej-paper:#f6fbfa;
      --ej-surface:#ffffff;
      --ej-teal:#009688;
      --ej-teal-strong:#00796f;
      --ej-mint:#e7f8f5;
      --ej-shadow:0 24px 70px rgba(15,23,42,.18);
    }
    .ej-shell{
      position:fixed;
      right:20px;
      bottom:20px;
      z-index:2147483647;
      width:420px;
      max-width:calc(100vw - 28px);
      max-height:84vh;
      color:var(--ej-ink);
      font-family:"Plus Jakarta Sans Variable","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif;
      border:1px solid rgba(0,150,136,.16);
      border-radius:16px;
      background:rgba(246,251,250,.96);
      box-shadow:var(--ej-shadow);
      overflow:hidden;
      backdrop-filter:blur(18px);
    }
    .ej-shell.minimized{width:308px}
    .ej-toolbar{
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:12px;
      padding:12px;
      background:linear-gradient(180deg,#ffffff 0%,#f7fbfa 100%);
      border-bottom:1px solid var(--ej-line);
    }
    .ej-title-group{
      display:flex;
      align-items:center;
      gap:10px;
      min-width:0;
    }
    .ej-brand{
      display:grid;
      place-items:center;
      width:36px;
      height:36px;
      border-radius:10px;
      color:var(--ej-teal-strong);
      background:var(--ej-mint);
      box-shadow:inset 0 0 0 1px rgba(0,150,136,.14);
      flex:0 0 auto;
    }
    .ej-title-copy{min-width:0}
    .ej-title-copy strong{
      display:block;
      color:var(--ej-ink);
      font-size:14px;
      font-weight:820;
      line-height:1.2;
    }
    .ej-title-copy span{
      display:block;
      max-width:190px;
      margin-top:2px;
      color:var(--ej-muted);
      font-size:11px;
      font-weight:650;
      line-height:1.25;
      overflow:hidden;
      text-overflow:ellipsis;
      white-space:nowrap;
    }
    .ej-body{
      display:grid;
      gap:10px;
      padding:12px;
    }
    .ej-actions{
      display:grid;
      grid-template-columns:1fr 1.12fr;
      gap:8px;
    }
    .ej-actions :where(.n-button:last-child){grid-column:1 / -1}
    .ej-message{
      border:1px solid rgba(0,150,136,.15);
      background:#effbf8;
    }
    .ej-scroll{
      max-height:calc(84vh - 144px);
      padding-right:2px;
    }
    .ej-stack{
      display:grid;
      gap:10px;
      padding-bottom:2px;
    }
    .ej-card{
      background:var(--ej-surface);
      border:1px solid var(--ej-line);
      box-shadow:0 10px 30px rgba(15,23,42,.07);
    }
    .ej-section-head{
      display:flex;
      align-items:flex-start;
      justify-content:space-between;
      gap:10px;
    }
    .ej-section-copy{min-width:0}
    .ej-section-copy strong{
      display:block;
      color:var(--ej-ink);
      font-size:14px;
      font-weight:820;
      line-height:1.25;
    }
    .ej-section-copy span{
      display:block;
      margin-top:3px;
      color:var(--ej-muted);
      font-size:11px;
      font-weight:620;
      line-height:1.35;
      overflow-wrap:anywhere;
    }
    .ej-context-grid{
      display:grid;
      grid-template-columns:1fr 1fr;
      gap:8px;
    }
    .ej-context-hints{
      display:flex;
      flex-wrap:wrap;
      gap:6px;
    }
    .ej-context-hints span{
      display:inline-flex;
      align-items:center;
      min-height:24px;
      padding:0 9px;
      border-radius:999px;
      color:var(--ej-teal-strong);
      background:var(--ej-mint);
      border:1px solid rgba(0,150,136,.14);
      font-size:11px;
      font-weight:760;
    }
    .ej-version-list{
      display:grid;
      gap:8px;
      max-height:160px;
      overflow:auto;
      padding-right:2px;
    }
    .ej-version-button{
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:10px;
      width:100%;
      min-height:52px;
      padding:9px 10px;
      border:1px solid var(--ej-line);
      border-radius:10px;
      background:#fafdfc;
      color:var(--ej-ink);
      font:inherit;
      text-align:left;
      cursor:pointer;
    }
    .ej-version-button.active{
      border-color:rgba(0,150,136,.42);
      background:#ecfaf6;
      box-shadow:0 8px 20px rgba(0,150,136,.1);
    }
    .ej-version-main{
      display:grid;
      gap:3px;
      min-width:0;
    }
    .ej-version-main strong{
      color:var(--ej-ink);
      font-size:12px;
      font-weight:800;
      line-height:1.25;
      overflow:hidden;
      text-overflow:ellipsis;
      white-space:nowrap;
    }
    .ej-version-main small{
      color:var(--ej-muted);
      font-size:11px;
      font-weight:620;
      overflow:hidden;
      text-overflow:ellipsis;
      white-space:nowrap;
    }
    .ej-version-check{
      flex:0 0 auto;
      min-width:42px;
      color:var(--ej-muted);
      font-size:11px;
      font-weight:780;
      text-align:right;
    }
    .ej-version-check.active{color:var(--ej-teal-strong)}
    .ej-plan-card{
      margin-bottom:2px;
      border-color:rgba(0,150,136,.24);
      box-shadow:0 16px 42px rgba(0,150,136,.10);
    }
    .ej-plan-head-actions{
      display:flex;
      align-items:center;
      justify-content:flex-end;
      gap:6px;
      flex:0 0 auto;
    }
    .ej-plan-metrics{
      display:grid;
      grid-template-columns:repeat(3,1fr);
      gap:8px;
    }
    .ej-plan-metrics span{
      display:grid;
      gap:2px;
      min-height:46px;
      align-content:center;
      padding:8px 10px;
      border:1px solid rgba(0,150,136,.14);
      border-radius:10px;
      background:#f3fcfa;
    }
    .ej-plan-metrics strong{
      color:var(--ej-ink);
      font-size:17px;
      font-weight:860;
      line-height:1;
    }
    .ej-plan-metrics small{
      color:var(--ej-muted);
      font-size:11px;
      font-weight:700;
      line-height:1.2;
    }
    .ej-field-list{
      display:grid;
      gap:9px;
      padding-right:2px;
    }
    .ej-field-card{
      display:grid;
      gap:9px;
      padding:10px;
      border:1px solid rgba(29,29,31,.10);
      border-radius:12px;
      background:#fff;
      box-shadow:0 8px 22px rgba(15,23,42,.05);
    }
    .ej-field-card.review{
      border-color:rgba(214,148,0,.26);
      background:#fffaf0;
    }
    .ej-field-card.memory{
      border-color:rgba(0,150,136,.28);
    }
    .ej-field-head{
      display:grid;
      grid-template-columns:auto minmax(0,1fr) auto;
      align-items:start;
      gap:9px;
    }
    .ej-field-index{
      display:grid;
      place-items:center;
      width:30px;
      height:30px;
      border-radius:9px;
      color:var(--ej-teal-strong);
      background:var(--ej-mint);
      font-size:11px;
      font-weight:860;
      letter-spacing:0;
    }
    .ej-field-copy{
      min-width:0;
      display:grid;
      gap:2px;
    }
    .ej-field-copy strong{
      min-width:0;
      color:var(--ej-ink);
      font-size:12px;
      font-weight:840;
      line-height:1.3;
      overflow-wrap:anywhere;
    }
    .ej-field-copy small{
      color:var(--ej-muted);
      font-size:10px;
      font-weight:620;
      line-height:1.3;
      overflow:hidden;
      text-overflow:ellipsis;
      white-space:nowrap;
    }
    .ej-field-tags{
      display:flex;
      align-items:center;
      justify-content:flex-end;
      gap:5px;
      min-width:0;
    }
    .ej-confidence-row{
      display:grid;
      grid-template-columns:auto minmax(0,1fr);
      align-items:center;
      gap:8px;
    }
    .ej-confidence-label{
      color:var(--ej-muted);
      font-size:10px;
      font-weight:760;
      white-space:nowrap;
    }
    .ej-confidence-track{
      display:block;
      height:6px;
      overflow:hidden;
      border-radius:999px;
      background:#e8efed;
    }
    .ej-confidence-track i{
      display:block;
      height:100%;
      border-radius:inherit;
      background:linear-gradient(90deg,var(--ej-teal),#35c9b7);
    }
    .ej-field-foot{
      display:grid;
      gap:4px;
    }
    .ej-panel-backdrop{
      position:fixed;
      inset:0;
      z-index:2147483647;
      display:flex;
      justify-content:flex-end;
      align-items:flex-end;
      pointer-events:none;
    }
    .ej-field-panel{
      width:720px;
      max-width:calc(100vw - 24px);
      max-height:88vh;
      margin:0 20px 20px 0;
      overflow:hidden;
      border:1px solid rgba(0,150,136,.18);
      border-radius:16px;
      background:rgba(250,253,252,.98);
      box-shadow:0 30px 90px rgba(15,23,42,.24);
      pointer-events:auto;
    }
    .ej-field-panel-head{
      display:flex;
      align-items:flex-start;
      justify-content:space-between;
      gap:12px;
      padding:14px;
      border-bottom:1px solid var(--ej-line);
      background:#fff;
    }
    .ej-field-panel-head strong{
      display:block;
      color:var(--ej-ink);
      font-size:15px;
      font-weight:860;
      line-height:1.2;
    }
    .ej-field-panel-head span{
      display:block;
      margin-top:4px;
      color:var(--ej-muted);
      font-size:11px;
      font-weight:650;
    }
    .ej-field-panel-scroll{max-height:calc(88vh - 64px)}
    .ej-field-panel-body{
      display:grid;
      gap:12px;
      padding:12px;
    }
    .ej-panel-section{
      display:grid;
      gap:10px;
      padding:12px;
      border:1px solid var(--ej-line);
      border-radius:12px;
      background:#fff;
      box-shadow:0 8px 24px rgba(15,23,42,.05);
    }
    .ej-panel-section-head{
      display:flex;
      align-items:flex-start;
      justify-content:space-between;
      gap:10px;
    }
    .ej-panel-section-head strong{
      display:block;
      color:var(--ej-ink);
      font-size:13px;
      font-weight:840;
      line-height:1.25;
    }
    .ej-panel-section-head span{
      display:block;
      margin-top:3px;
      color:var(--ej-muted);
      font-size:11px;
      font-weight:620;
    }
    .ej-mapping-list,
    .ej-memory-table{
      display:grid;
      gap:8px;
    }
    .ej-mapping-row{
      display:grid;
      grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) auto;
      gap:10px;
      align-items:start;
      padding:10px;
      border:1px solid rgba(29,29,31,.1);
      border-radius:10px;
      background:#fbfdfc;
    }
    .ej-mapping-row.hit{
      border-color:rgba(0,150,136,.26);
      background:#f1fbf8;
    }
    .ej-mapping-main,
    .ej-mapping-values{
      display:grid;
      gap:3px;
      min-width:0;
    }
    .ej-mapping-main strong{
      color:var(--ej-ink);
      font-size:12px;
      font-weight:820;
      overflow-wrap:anywhere;
    }
    .ej-mapping-main small,
    .ej-mapping-locator{
      color:var(--ej-muted);
      font-size:10px;
      font-weight:600;
      overflow-wrap:anywhere;
    }
    .ej-mapping-values span{
      color:var(--ej-muted);
      font-size:11px;
      font-weight:650;
      overflow-wrap:anywhere;
    }
    .ej-mapping-values b{
      color:var(--ej-ink);
      font-weight:760;
    }
    .ej-mapping-tags{
      display:flex;
      flex-wrap:wrap;
      justify-content:flex-end;
      gap:5px;
    }
    .ej-filter-group,
    .ej-memory-actions{
      display:flex;
      align-items:center;
      justify-content:flex-end;
      flex-wrap:wrap;
      gap:6px;
    }
    .ej-filter-button{
      min-height:26px;
      padding:0 9px;
      border:1px solid var(--ej-line);
      border-radius:999px;
      background:#fff;
      color:var(--ej-muted);
      font:inherit;
      font-size:11px;
      font-weight:760;
      cursor:pointer;
    }
    .ej-filter-button.active{
      color:var(--ej-teal-strong);
      border-color:rgba(0,150,136,.3);
      background:var(--ej-mint);
    }
    .ej-memory-row{
      display:grid;
      gap:8px;
      padding:10px;
      border:1px solid rgba(29,29,31,.1);
      border-radius:10px;
      background:#fbfdfc;
    }
    .ej-memory-row.disabled{
      opacity:.66;
      background:#f5f7f7;
    }
    .ej-memory-row-top,
    .ej-memory-meta{
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:8px;
    }
    .ej-memory-row-top strong{
      color:var(--ej-ink);
      font-size:12px;
      font-weight:820;
      overflow-wrap:anywhere;
    }
    .ej-memory-toggle{
      display:flex;
      align-items:center;
      gap:5px;
      color:var(--ej-muted);
      font-size:11px;
      font-weight:740;
      white-space:nowrap;
    }
    .ej-memory-grid{
      display:grid;
      grid-template-columns:1fr 1fr 1.2fr 82px;
      gap:7px;
    }
    .ej-memory-meta{
      color:var(--ej-muted);
      font-size:10px;
      font-weight:620;
      overflow-wrap:anywhere;
    }
    .ej-meta{
      color:var(--ej-muted);
      font-size:11px;
      font-weight:620;
      overflow-wrap:anywhere;
    }
    .ej-locator{
      color:#98a2a0;
      font-size:10px;
      font-weight:560;
      line-height:1.35;
      overflow-wrap:anywhere;
    }
    .ej-warning{
      color:#9a6700;
      font-size:11px;
      font-weight:760;
    }
    .ej-reason{
      color:var(--ej-muted);
      font-size:11px;
      line-height:1.45;
    }
    .ej-shell :where(.n-card){border-radius:12px}
    .ej-shell :where(.n-card__content){padding:12px}
    .ej-shell :where(.n-button){border-radius:10px;font-weight:760}
    .ej-shell :where(.n-button__content){
      min-width:0;
      white-space:nowrap;
    }
    .ej-shell :where(.n-input){border-radius:10px}
    .ej-shell :where(.n-input__input-el,.n-input__textarea-el){font-size:12px;line-height:1.55}
    .ej-shell :where(.n-alert){border-radius:10px}
    @media (max-width:520px){
      .ej-shell{
        right:10px;
        bottom:10px;
        width:calc(100vw - 20px);
      }
      .ej-actions{grid-template-columns:1fr}
      .ej-context-grid{grid-template-columns:1fr}
      .ej-field-panel{
        width:calc(100vw - 20px);
        margin:0 10px 10px 0;
      }
      .ej-mapping-row{grid-template-columns:1fr}
      .ej-mapping-tags{justify-content:flex-start}
      .ej-memory-grid{grid-template-columns:1fr}
    }
    @media (prefers-reduced-motion: no-preference){
      .ej-shell :where(.n-button),
      .ej-version-button{
        transition:transform 160ms ease,box-shadow 160ms ease,background 160ms ease,border-color 160ms ease;
      }
      .ej-shell :where(.n-button:hover:not(:disabled)),
      .ej-version-button:hover{
        transform:translateY(-1px);
      }
      .ej-field-card{
        transition:border-color 160ms ease,box-shadow 160ms ease;
      }
      .ej-field-card:hover{
        border-color:rgba(0,150,136,.30);
        box-shadow:0 12px 28px rgba(15,23,42,.08);
      }
    }
  `;
}
