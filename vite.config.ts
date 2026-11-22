import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  // Identificador único do build — usado para versionar o service worker
  // (força atualização/limpeza de cache a cada deploy).
  define: {
    __BUILD_ID__: JSON.stringify(Date.now().toString(36)),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    host: true,
  },
  build: {
    rollupOptions: {
      output: {
        // Separa bibliotecas grandes em chunks de vendor com cache próprio —
        // não recarregam quando só o código da aplicação muda.
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          // recharts fica fora: as dependências dele (ex.: clsx, usado em todo o app)
          // puxavam o chunk de gráficos para a primeira carga. Sem a entrada, ele só
          // é baixado nas telas com gráfico (relatórios).
          'vendor-supabase': ['@supabase/supabase-js'],
          'vendor-observability': ['@sentry/react', 'posthog-js'],
        },
      },
    },
  },
});
