import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-vue'],
  manifest: {
    name: 'EasyJob Resume Autofill',
    short_name: 'EasyJob',
    description: 'AI-assisted resume autofill for job application forms. Preview first, fill once, never auto-submit.',
    version: '0.1.0',
    permissions: ['storage', 'activeTab', 'scripting'],
    host_permissions: ['https://api.deepseek.com/*'],
    action: {
      default_title: 'EasyJob Autofill',
    },
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
  },
});
