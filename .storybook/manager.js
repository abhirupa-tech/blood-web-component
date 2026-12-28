import { addons } from 'storybook/manager-api';
import { create } from 'storybook/theming';

const dark = matchMedia('(prefers-color-scheme: dark)').matches;
addons.setConfig({
  theme: create({
    base: dark ? 'dark' : 'light', brandTitle: 'agentry-ui', brandUrl: './',
    fontBase: 'system-ui, sans-serif', fontCode: 'ui-monospace, monospace', appBorderRadius: 12, inputBorderRadius: 10,
    ...(dark ? { appBg: '#121214', appContentBg: '#0c0c0e', appPreviewBg: '#0c0c0e', barBg: '#0c0c0e', colorSecondary: '#7c7a88', barSelectedColor: '#e6e1e5' }
      : { appBg: '#f7f7f8', appContentBg: '#ffffff', barBg: '#ffffff', colorSecondary: '#1c1b1f', barSelectedColor: '#1c1b1f' }),
  }),
});

// The menu lists one documentation page per component. Its examples are on that page.
addons.register('docs-only', (api) => { void api.setFilter('docs-only', (item) => item.type === 'docs' || !item.title.startsWith('Components/')); });
