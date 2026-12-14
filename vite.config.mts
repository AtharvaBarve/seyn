import { defineConfig } from 'vite';

export default defineConfig({
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  publicDir: false,
  build: {
    target: 'chrome148',
    outDir: 'renderer-build',
    license: { fileName: 'THIRD-PARTY-LICENSES.md' },
    lib: {
      entry: 'src/renderer/react/entry.tsx',
      name: 'SeynReactViews',
      formats: ['iife'],
      fileName: () => 'react-views.js',
    },
  },
});
