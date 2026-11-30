import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    target: 'es2022',
    license: { fileName: 'THIRD_PARTY_LICENSES.md' },
    outDir: '../ui/shell-dist',
    emptyOutDir: true,
    lib: {
      entry: 'src/entry.tsx',
      formats: ['es'],
      fileName: () => 'shell.js',
      cssFileName: 'shell',
    },
  },
});
