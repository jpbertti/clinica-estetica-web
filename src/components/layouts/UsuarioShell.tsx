import { useEffect } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { LogIn, SearchX, WifiOff } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useClinicSelection } from '@/stores/clinicSelection';
import { useAppConfig } from '@/stores/appConfig';
import { useAuth } from '@/stores/auth';
import { clinicasRepo } from '@/repositories/clinicas';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { NotificationCenter } from '@/components/common/NotificationCenter';
import { GuiaCliente } from '@/components/common/GuiaCliente';
import { useSairDaConta } from '@/features/auth/useSairDaConta';
import { useT } from '@/i18n';
import { guardarCupomDoLink } from '@/features/cuponsClinica/cupons';
import { ConviteAvisos } from '@/features/avisos/ConviteAvisos';
import { AppShell } from './nav/AppShell';
import { AccountMenu } from './nav/AccountMenu';
import type { NavItem } from './nav/types';
import { useEvento } from '@/hooks/useEvento';

const CLINICAS: NavItem = { to: '/clinicas', label: 'navegacao.clinicas', icon: iconeSistema('clinicas') };
const AGENDA: NavItem = { to: '/agenda', label: 'navegacao.agendamentos', icon: iconeSistema('calendario-agendar') };
const PERFIL: NavItem = { to: '/perfil', label: 'navegacao.perfil', icon: iconeSistema('user') };
const ITENS = [CLINICAS, AGENDA, PERFIL];

/** Telas de fluxo e de resultado: sem barra de baixo (o botão da tela é a saída). */
const FLUXO = [
  /^\/c\/[^/]+\/(pacote-confirmacao|pacote-sessao-selecao|agendamento|confirmacao-agendamento|opcoes-pagamento|checkout|sucesso-agendamento)/,
  /^\/(checkout|cancelar-agendamento|sucesso-cancelamento|sucesso-manter-agendamento|reagendamento-sucesso|avaliar-atendimento|avaliar-sucesso|confirmacao-logout)/,
];

/**
 * Shell do cliente. Tem duas modalidades:
 *
 *  a) Rotas com `/c/:slug/...` — resolve a clínica selecionada via slug.
 *  b) Rotas sem slug (`/agenda`, `/perfil`, etc.) — cliente cross-clínica;
 *     usa a última seleção persistida (se houver).
 *
 * O visitante (sem login) vê "Entrar" no lugar da conta.
 */
export function UsuarioShell() {
  const t = useT();
  const params = useParams<{ slug?: string }>();
  const isAuthenticated = useAuth((s) => s.isAuthenticated);
  const userId = useAuth((s) => s.userId);
  const { setFromSlug, id: clinicaId, slug: slugAtual, status, slugPedido } = useClinicSelection();
  const { loadConfig, clinicaId: configClinicaId } = useAppConfig();
  // Tour guiado: abre com ?guia=1 ("Tour guiado" em Ajuda e suporte).
  const [busca, setBusca] = useSearchParams();
  const guiaAberto = busca.get('guia') === '1' && isAuthenticated;
  const fecharGuia = () => {
    const p = new URLSearchParams(busca);
    p.delete('guia');
    setBusca(p, { replace: true });
  };

  // Quando a URL muda para um slug novo, resolve no banco e carrega config.
  useEffect(() => {
    if (params.slug) {
      setFromSlug(params.slug);
    }
  }, [params.slug, setFromSlug]);

  // Link de divulgação do cupom (/c/:slug?cupom=CODIGO, item 12.8): o código
  // fica guardado na aba e entra sozinho depois de agendar.
  const cupomDoLink = busca.get('cupom');
  useEffect(() => {
    if (params.slug && cupomDoLink) guardarCupomDoLink(params.slug, cupomDoLink);
  }, [params.slug, cupomDoLink]);

  // Abriu a página de uma clínica: ela entra nas promoções da cliente.
  useEffect(() => {
    if (userId && params.slug && clinicaId && slugAtual === params.slug) {
      void clinicasRepo.registrarVisita(userId, clinicaId);
    }
  }, [userId, params.slug, clinicaId, slugAtual]);

  // Sincroniza appConfig com a clínica selecionada.
  // Só reage à troca de clínica; a config que já está carregada é lida na hora.
  const sincronizarConfig = useEvento((id: string | null) => {
    if (id && id !== configClinicaId) loadConfig(id);
  });
  useEffect(() => {
    sincronizarConfig(clinicaId);
  }, [clinicaId, sincronizarConfig]);

  // Slug inexistente, clínica inativa ou falha ao buscar (item 2.19).
  const indisponivel =
    params.slug && slugPedido === params.slug && (status === 'nao_encontrada' || status === 'erro') ? (
      <ClinicaIndisponivel
        semRede={status === 'erro'}
        onTentar={() => void setFromSlug(params.slug!)}
      />
    ) : undefined;

  const sairDaConta = useSairDaConta('cliente');
  const sair = () => { void sairDaConta(); };

  return (
    <>
    <AppShell
      convite={<ConviteAvisos />}
      menu={ITENS}
      abas={ITENS}
      titulo={<img loading="eager" src="/lembre_escrito_360.webp" alt="Lembrê" width={720} height={241} className="h-7 w-auto" />}
      acoes={
        isAuthenticated ? (
          <NotificationCenter />
        ) : (
          <>
            <Link to="/cadastro-clinica" className="link-action hidden text-sm sm:inline">
              {t('autenticacao.login.registerClinic')}
            </Link>
            <span className="md:hidden">
              <LanguageSwitcher />
            </span>
            <Link
              to="/login"
              className="inline-flex h-9 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-600"
            >
              <LogIn className="h-4 w-4" />
              {t('autenticacao.login.submit')}
            </Link>
          </>
        )
      }
      conta={isAuthenticated ? <AccountMenu items={[PERFIL, AGENDA]} onSair={sair} /> : null}
      onSair={isAuthenticated ? sair : undefined}
      larguraMaxima
      semBarraEm={FLUXO}
      conteudo={indisponivel}
    />
    {guiaAberto && <GuiaCliente onFim={fecharGuia} />}
    </>
  );
}

function ClinicaIndisponivel({ semRede, onTentar }: { semRede: boolean; onTentar: () => void }) {
  const t = useT();
  const navigate = useNavigate();
  return (
    <EmptyState
      className="min-h-[60dvh]"
      icon={semRede ? <WifiOff /> : <SearchX />}
      title={semRede ? t('clinica.loadErrorTitle') : t('clinica.notFoundTitle')}
      description={semRede ? t('erro.offline') : t('clinica.notFoundBody')}
      action={
        semRede ? (
          <Button onClick={onTentar}>{t('comum.tryAgain')}</Button>
        ) : (
          <Button onClick={() => navigate('/clinicas')}>{t('clinica.seeClinics')}</Button>
        )
      }
    />
  );
}
