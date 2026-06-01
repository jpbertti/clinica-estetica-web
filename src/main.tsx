import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { QueryClientProvider } from '@tanstack/react-query';
import { router } from '@/routes';
import { useAuth } from '@/stores/auth';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { queryClient } from '@/lib/queryClient';
import { initMonitoring } from '@/lib/monitoring';
import { initAnalytics } from '@/lib/analytics';
import './index.css';

// Observabilidade — inicializa antes do app subir. Ambas são no-op se as envs
// (VITE_SENTRY_DSN / VITE_POSTHOG_KEY) não estiverem definidas.
initMonitoring();
initAnalytics();

// PWA: registra o service worker só em produção (em dev atrapalharia o HMR).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* registro do SW é best-effort */
    });
  });
}

function Boot() {
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    (async () => {
      await useAuth.getState().initialize();
      // Em modo multi-clínica, NÃO carregamos config aqui — ela depende de
      // qual clínica está ativa. Os shells (UsuarioShell via slug,
      // AdminShell/ProfissionalShell via auth.clinicaAtivaId) chamam
      // `useAppConfig.loadConfig(clinicaId)` quando souberem qual clínica.
      // Restauramos só a seleção persistida do cliente.
      try {
        const { useClinicSelection } = await import('@/stores/clinicSelection');
        await useClinicSelection.getState().restoreFromStorage();
      } catch {
        /* opcional */
      }
      setReady(true);
    })();
  }, []);

  if (!ready) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-bg">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <>
      <RouterProvider router={router} />
      <Toaster position="top-right" toastOptions={{ duration: 3500 }} />
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <Boot />
      </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
