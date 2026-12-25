import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useSearchParams } from 'react-router-dom';
import { notificationsRepo } from '@/repositories/notifications';
import { Tabs } from '@/components/ui/Tabs';
import { useAuth } from '@/stores/auth';
import { useT } from '@/i18n';
import { cn } from '@/lib/cn';
import { VIDRO_CELULAR } from '@/components/layouts/nav/vidro';
import { avisoDaBusca, numeroNoIcone } from '@/features/avisos/avisos';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Sino = iconeSistema('vazio-notificacoes');

type Aba = 'notificacoes' | 'atividades';

// Os modais só baixam quando o sino é aberto (ficam fora da primeira carga).
const carregarNotificacoes = () => import('@/components/common/UserNotificationsModal');
const carregarAtividades = () => import('@/components/common/AtividadesScreen');
const UserNotificationsModal = lazy(() => carregarNotificacoes().then((m) => ({ default: m.UserNotificationsModal })));
const AtividadesScreen = lazy(() => carregarAtividades().then((m) => ({ default: m.AtividadesScreen })));
/** Adianta o download quando o ponteiro/foco chega no sino (o clique abre sem espera). */
const preCarregar = () => {
  void carregarNotificacoes().catch(() => {});
  void carregarAtividades().catch(() => {});
};

/**
 * Sino único do app (DESIGN.md › Navegação). Um número só, com a soma do que não
 * foi lido. Para o admin (`atividades`) o modal tem duas abas: Notificações
 * (avisos do próprio usuário) e Atividades (o que aconteceu na clínica).
 * O toque num push sem link chega com `?aviso=<id>`: o sino abre direto nele.
 * O número de não lidas também vai para o ícone do app, onde o aparelho aceita.
 */
export function NotificationCenter({ atividades = false }: { atividades?: boolean }) {
  const t = useT();
  const location = useLocation();
  const userId = useAuth((s) => s.userId);
  const clinicaId = useAuth((s) => s.clinicaAtivaId);
  const comAtividades = atividades && !!clinicaId;

  const [naoLidas, setNaoLidas] = useState({ notificacoes: 0, atividades: 0 });
  const [aberto, setAberto] = useState(false);
  const [aba, setAba] = useState<Aba>('notificacoes');
  /** Depois da primeira abertura, a troca de aba não repete a entrada do modal. */
  const [trocouAba, setTrocouAba] = useState(false);
  /** Aviso a abrir direto (vem do toque no push). */
  const [inicial, setInicial] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const avisoPedido = avisoDaBusca(location.search);

  const atualizar = useCallback(() => {
    if (userId) {
      notificationsRepo
        .getUnreadCount(userId)
        .then((n) => {
          setNaoLidas((v) => ({ ...v, notificacoes: n }));
          numeroNoIcone(n);
        })
        .catch(() => {});
    }
    if (comAtividades && clinicaId) {
      import('@/repositories/dashboard')
        .then(({ dashboardRepo }) => dashboardRepo.countUnreadActivities(clinicaId))
        .then((n) => setNaoLidas((v) => ({ ...v, atividades: n })))
        .catch(() => {});
    }
  }, [userId, clinicaId, comAtividades]);

  useEffect(() => {
    atualizar();
    const timer = window.setInterval(atualizar, 60_000);
    window.addEventListener('notif:changed', atualizar);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('notif:changed', atualizar);
    };
  }, [atualizar, location.pathname]);

  useEffect(() => {
    if (!avisoPedido || !userId) return;
    setInicial(avisoPedido);
    setAba('notificacoes');
    setTrocouAba(false);
    setAberto(true);
    const p = new URLSearchParams(params);
    p.delete('aviso');
    setParams(p, { replace: true });
  }, [avisoPedido, userId, params, setParams]);

  if (!userId) return null;

  const total = naoLidas.notificacoes + (comAtividades ? naoLidas.atividades : 0);
  const abrir = () => {
    // Abre direto onde há novidade: notificações primeiro, depois atividades.
    setAba(naoLidas.notificacoes === 0 && naoLidas.atividades > 0 && comAtividades ? 'atividades' : 'notificacoes');
    setTrocouAba(false);
    setAberto(true);
  };
  const fechar = () => {
    setAberto(false);
    setInicial(null);
    atualizar();
  };

  const rotulo = (texto: string, n: number) => (n > 0 ? `${texto} (${n > 99 ? '99+' : n})` : texto);
  const abas = comAtividades ? (
    <Tabs<Aba>
      items={[
        { id: 'notificacoes', label: rotulo(t('comum.notificacoes'), naoLidas.notificacoes) },
        { id: 'atividades', label: rotulo(t('centralAtividades.activities'), naoLidas.atividades) },
      ]}
      value={aba}
      onChange={(v) => {
        setAba(v);
        setTrocouAba(true);
        atualizar();
      }}
    />
  ) : undefined;

  return (
    <>
      <button type="button"
        onClick={abrir}
        onPointerEnter={preCarregar}
        onFocus={preCarregar}
        onTouchStart={preCarregar}
        className={cn('icon-btn relative text-primary hover:bg-bg', VIDRO_CELULAR)}
        data-guia="sino"
        title={t('comum.notificacoes')}
      >
        <span className="sr-only">{total > 0 ? `${t('comum.notificacoes')} (${total})` : t('comum.notificacoes')}</span>
        <Sino />
        {total > 0 && (
          <span aria-hidden className="num absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-status-error px-1 text-xs font-bold leading-none text-white ring-2 ring-white">
            {total > 99 ? '99+' : total}
          </span>
        )}
      </button>
      {/* No body: o topo fixo cria uma camada própria e prenderia o modal atrás da barra de baixo. */}
      {aberto &&
        createPortal(
          <Suspense fallback={null}>
            {aba === 'atividades' && clinicaId ? (
              <AtividadesScreen clinicaId={clinicaId} onClose={fechar} tabs={abas} instant={trocouAba} />
            ) : (
              <UserNotificationsModal userId={userId} onClose={fechar} tabs={abas} instant={trocouAba} inicial={inicial} />
            )}
          </Suspense>,
          document.body,
        )}
    </>
  );
}
