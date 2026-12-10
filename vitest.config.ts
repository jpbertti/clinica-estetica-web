import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // As guardas de design (src/theme) leem todos os arquivos do projeto; com a
    // cobertura ligada (como no CI) elas passam dos 5 s padrão.
    testTimeout: 20_000,
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.{test,spec}.{ts,tsx}',
        'src/test/**',
        'src/**/*.d.ts',
        'src/main.tsx',
      ],
      // Fase 3, item 3.6: piso de cobertura das camadas de dados e regras.
      // O CI roda com --coverage e falha se ficar abaixo. Suba quando a
      // cobertura subir; não abaixe para passar.
      thresholds: {
        'src/{repositories,features,utils}/**': { lines: 40 },
      },
    },
  },
});
