import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { AppToaster } from '@/components/feedback/AppToaster';
import { ConfirmHost } from '@/components/dialogs/ConfirmDialog';
import { QueryClientProvider } from '@tanstack/react-query';
import { router } from '@/routes';
import { useAuth } from '@/stores/auth';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { CookieConsentBanner } from '@/components/common/CookieConsentBanner';
import { queryClient } from '@/lib/queryClient';
import { captureError, initMonitoring } from '@/lib/monitoring';
import { initAnalytics } from '@/lib/analytics';
import { iniciarVitais } from '@/lib/vitais';
import { idiomaPronto } from '@/i18n';
import './index.css';
import { VelloraLoader } from '@/components/common/VelloraLoader';

// Injetado pelo Vite (define) — muda a cada build p/ versionar o service worker.
declare const __BUILD_ID__: string;

// Observabilidade — inicializa antes do app subir. Ambas são no-op se as envs
// (VITE_SENTRY_DSN / VITE_POSTHOG_KEY) não estiverem definidas.
initMonitoring();
initAnalytics();
// Core Web Vitals reais (só saem com o consentimento de cookies, pelo track).
iniciarVitais();

// PWA / Service Worker.
if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(`/sw.js?v=${__BUILD_ID__}`).then((reg) => {
        // Checa se há versão nova sempre que a aba volta ao foco.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') reg.update().catch(() => {});
        });
      }).catch(() => {
        /* registro do SW é best-effort */
      });
    });
    // Quando um SW novo assume o controle (após deploy), recarrega UMA vez para
    // a aba passar a usar os bundles novos — evita ficar travado em chunk velho.
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    });
  } else {
    // DEV: remove qualquer SW/caches de um build/preview anterior que estariam
    // interceptando o Vite e causando "tela carregando" até o Ctrl+Shift+R.
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((r) => r.unregister());
    }).catch(() => {});
    if (typeof caches !== 'undefined') {
      caches.keys().then((keys) => keys.forEach((k) => caches.delete(k))).catch(() => {});
    }
  }
}

function Boot() {
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        setReady(true);
      }
    };
    (async () => {
      // Dicionário do idioma salvo (inglês é baixado à parte) junto da sessão.
      const idioma = idiomaPronto();
      try {
        await useAuth.getState().initialize();
        // Em modo multi-clínica, NÃO carregamos config aqui — ela depende de
        // qual clínica está ativa. Os shells (UsuarioShell via slug,
        // AdminShell/ProfissionalShell via auth.clinicaAtivaId) chamam
        // `useAppConfig.loadConfig(clinicaId)` quando souberem qual clínica.
        // Restauramos só a seleção persistida do cliente.
        try {
          const { useClinicSelection } = await import('@/stores/clinicSelection');
          await useClinicSelection.getState().restoreFromStorage();
        } catch (e) {
          // Opcional: segue, mas fica registrado.
          captureError(e, { onde: 'init.restaurarClinica' });
        }
      } catch (e) {
        // Mesmo se a inicialização falhar, renderiza (guard manda p/ login): segue, mas fica registrado.
        captureError(e, { onde: 'init.auth' });
      } finally {
        await idioma;
        finish();
      }
    })();
    // Rede travada / sessão pendurada não podem prender o app no spinner.
    const t = setTimeout(finish, 8000);
    return () => clearTimeout(t);
  }, []);

  if (!ready) {
    return (
      <VelloraLoader variant="app" />
    );
  }

  return (
    <>
      <RouterProvider router={router} future={{ v7_startTransition: true }} />
      <CookieConsentBanner />
      <AppToaster />
      <ConfirmHost />
    </>
  );
}

// No desenvolvimento o Vite pode reexecutar este arquivo (ao trocar textos do i18n, por exemplo).
// Criar outra raiz no mesmo elemento quebra o React ("removeChild ... not a child"): reaproveita a primeira.
const container = document.getElementById('root')! as HTMLElement & { __raiz?: ReactDOM.Root };
const raiz = container.__raiz ?? (container.__raiz = ReactDOM.createRoot(container));
raiz.render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <Boot />
      </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
