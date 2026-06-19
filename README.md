# EasyJob Resume Autofill

EasyJob 是一个开源的 Chrome/Edge Manifest V3 简历自动填写插件。它会识别当前招聘表单，调用用户自己的 DeepSeek API Key 生成填写计划，在弹窗中预览后再一键写入页面。

默认界面为中文，并支持中文 / English 切换。插件不会自动提交申请、不会绕过验证码、不会批量投递。

## 功能

- Chrome/Edge 插件，基于 WXT、Vue 3、TypeScript、pnpm。
- 中文默认界面，设置页和弹窗均支持中英切换。
- 本地保存 DeepSeek API Key、模型设置和候选人资料。
- 支持上传 PDF、DOCX、TXT 简历并解析成结构化资料。
- 支持手动编辑 Candidate Profile JSON。
- 当前页面扫描后生成可预览的 FillPlan。
- 预览确认后一次性填写当前页面。
- 支持 input、textarea、select、radio、checkbox、contenteditable。
- 文件上传字段会提醒用户手动处理。
- 无遥测、无项目后端。

## 开发

```bash
corepack pnpm install
corepack pnpm dev
```

Edge 开发：

```bash
corepack pnpm dev:edge
```

验证：

```bash
corepack pnpm typecheck
corepack pnpm test
corepack pnpm build
corepack pnpm build:edge
```

构建产物：

- Chrome：`.output/chrome-mv3`
- Edge：`.output/edge-mv3`

## 使用方式

1. 在浏览器扩展管理页加载 `.output/chrome-mv3` 或 `.output/edge-mv3`。
2. 打开 EasyJob 设置页。
3. 保存 DeepSeek API Key，选择模型和界面语言。
4. 上传简历，或直接编辑候选人资料 JSON。
5. 打开招聘表单页面。
6. 在插件弹窗点击“分析当前页面”。
7. 查看填写预览。
8. 点击“确认填写”，然后回到网页人工核对并自行提交。

## Privacy

EasyJob stores settings and candidate profile data in browser local extension storage. It sends data to DeepSeek only when the user uploads a resume for parsing or requests a fill plan for the active page. See [PRIVACY.md](./PRIVACY.md).

## 发布清单

- 检查 `wxt.config.ts` 权限。
- 确认图标、截图、隐私政策。
- 运行 `corepack pnpm build`。
- 运行 `corepack pnpm zip`。
- 提交 Chrome Web Store / Edge Add-ons 审核资料。

## License

MIT
# easejob
