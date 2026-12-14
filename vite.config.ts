import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { scriptPreCarregar } from './src/i18n/preCarregar';

/**
 * Põe no <head> um script pequeno, em arquivo próprio, que começa a baixar o
 * resto do pt-BR (src/i18n/pt-BR-resto.ts) fora das telas leves, sem esperar o
 * app subir. Um <script> no index.html não serve: o Vite junta com o main.tsx.
 */
function textosNaFrente(): Plugin {
  let arquivo = '';
  return {
    name: 'textos-na-frente',
    apply: 'build',
    // 'pre': roda antes do vite:build-html, que chama o transformIndexHtml abaixo.
    generateBundle: {
      order: 'pre',
      handler(_opcoes, bundle) {
        const resto = Object.values(bundle).find(
          (c) => c.type === 'chunk' && c.facadeModuleId?.replace(/\\/g, '/').endsWith('/src/i18n/pt-BR-resto.ts'),
        );
        if (!resto) this.error('o chunk do src/i18n/pt-BR-resto.ts sumiu do build');
        const ref = this.emitFile({ type: 'asset', name: 'textos.js', source: scriptPreCarregar(`/${resto.fileName}`) });
        arquivo = this.getFileName(ref);
      },
    },
    transformIndexHtml: {
      order: 'post',
      handler() {
        if (!arquivo) throw new Error('textos-na-frente: o script não foi gerado antes do index.html.');
        return [{ tag: 'script', attrs: { type: 'module', async: true, src: `/${arquivo}` }, injectTo: 'head' }];
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), textosNaFrente()],
  // Identificador único do build — usado para versionar o service worker
  // (força atualização/limpeza de cache a cada deploy).
  define: {
    __BUILD_ID__: JSON.stringify(Date.now().toString(36)),
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    port: 5173,
    host: true,
  },
  build: {
    rolldownOptions: {
      output: {
        // Separa bibliotecas grandes em chunks de vendor com cache próprio:
        // não recarregam quando só o código da aplicação muda.
        // Sentry e PostHog ficam fora: são baixados sob demanda depois da carga
        // (src/lib/monitoring.ts e analytics.ts).
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler|cookie|set-cookie-parser)[\\/]/,
            },
            { name: 'vendor-supabase', test: /[\\/]node_modules[\\/]@supabase[\\/]/ },
          ],
        },
      },
    },
  },
});
