/** @type {import('@storybook/web-components-vite').StorybookConfig} */
export default {
  framework: '@storybook/web-components-vite',
  stories: ['../stories/**/*.mdx', '../stories/**/*.stories.js'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y'],
  // The performance page runs the real benchmark files, and the results page reads the latest results.
  staticDirs: [{ from: '../bench', to: '/bench' }, { from: '../dist', to: '/dist' }, { from: '../results', to: '/results' }],
  core: { disableTelemetry: true },
  // Works from any folder, such as GitHub Pages' /blood-web-component/.
  viteFinal: (config) => ({ ...config, base: './', build: { ...config.build, chunkSizeWarningLimit: 2000 } }),
};
