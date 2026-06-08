import { useEffect } from 'react';
import { Outlet, useParams } from 'react-router-dom';
import { useClinicSelection } from '@/stores/clinicSelection';
import { useAppConfig } from '@/stores/appConfig';
import { RouteErrorBoundary } from '@/components/common/ErrorBoundary';
import { BottomNav } from './BottomNav';
import { useT } from '@/i18n';

/**
 * Shell do cliente. Tem duas modalidades:
 *
 *  a) Rotas com `/c/:slug/...` — resolve a clínica selecionada via slug.
 *  b) Rotas sem slug (`/agenda`, `/perfil`, etc.) — cliente cross-clínica;
 *     usa a última seleção persistida (se houver).
 *
 * As tabs do menu inferior linkam para a clínica selecionada (se houver) ou
 * para `/` quando o cliente ainda não escolheu.
 */
export function UsuarioShell() {
  const t = useT();
  const params = useParams<{ slug?: string }>();
  const { setFromSlug, id: clinicaId } = useClinicSelection();
  const { loadConfig, clinicaId: configClinicaId } = useAppConfig();

  // Quando a URL muda para um slug novo, resolve no banco e carrega config.
  useEffect(() => {
    if (params.slug) {
      setFromSlug(params.slug);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.slug]);

  // Sincroniza appConfig com a clínica selecionada.
  useEffect(() => {
    if (clinicaId && clinicaId !== configClinicaId) {
      loadConfig(clinicaId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicaId]);

  return (
    <div className="flex min-h-screen flex-col bg-bg pb-20">
      <a href="#conteudo" className="skip-link">{t('common.skipToContent')}</a>
      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-6 lg:px-8 focus:outline-none">
        <RouteErrorBoundary>
          <Outlet />
        </RouteErrorBoundary>
      </main>
      <BottomNav />
    </div>
  );
}
