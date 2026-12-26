import { Navigate, useLocation } from 'react-router-dom';
import { useEffect, type ReactNode } from 'react';
import { AvisoDeFalha } from '@/components/common/LimiteDaPagina';
import { LembreLoader } from '@/components/common/LembreLoader';
import { useAuth } from '@/stores/auth';
import { avisoDaBusca } from '@/features/avisos/avisos';
import { esquecerVolta, lerVolta } from '@/lib/voltaDepois';

/**
 * Multi-clínica route guard.
 *
 * Regras:
 * - Recovery mode → /redefinir-senha
 * - Falta o código do 2FA (mfaPendente) → só /verificar-codigo
 * - Não autenticado → /login (exceto rotas públicas)
 * - Autenticado em rota de login → home conforme papel:
 *   - super_admin → /super/clinicas
 *   - admin/profissional com >1 clínica → /escolher-clinica
 *   - admin/profissional com 1 clínica → /admin ou /profissional/agenda
 *   - cliente → /clinicas
 * - Cliente em /admin ou /profissional → redireciona pra /
 * - Logado em / (landing) → home do papel
 * - super_admin em /admin ou /profissional → pode passar (vê tudo)
 *
 * Rotas publicly browseable por cliente: /, /c/:slug/*, /agenda, /perfil, etc.
 */
export function RouteGuard({ children }: { children: ReactNode }) {
  const {
    ready,
    falhaDaSessao,
    retomarSessao,
    isAuthenticated,
    recoveryMode,
    mfaPendente,
    isAdmin,
    isProfissional,
    isSuperAdmin,
    clinicasAcessiveis,
    clinicaAtivaId,
  } = useAuth();
  const location = useLocation();
  const path = location.pathname;

  // Chegou ao ponto da reserva em que parou para entrar ou criar a conta (T-31):
  // o destino guardado já serviu.
  useEffect(() => {
    if (isAuthenticated && lerVolta()?.from === path) esquecerVolta();
  }, [isAuthenticated, path]);

  if (!ready) return <LembreLoader />;

  // Há login salvo, mas a conta não carregou (sem internet ou servidor fora do ar):
  // mandar para o login faria parecer que a pessoa saiu (T-07).
  if (falhaDaSessao && !isAuthenticated) {
    return <AvisoDeFalha erro={falhaDaSessao} onTentar={retomarSessao} />;
  }

  if (recoveryMode && path !== '/redefinir-senha') {
    return <Navigate to="/redefinir-senha" replace />;
  }

  // Senha certa, falta o código do app autenticador: nada além da tela do código.
  if (mfaPendente) {
    return path === '/verificar-codigo' ? <>{children}</> : <Navigate to="/verificar-codigo" replace />;
  }
  if (path === '/verificar-codigo' && !isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  const isAuthRoute =
    path === '/verificar-codigo' ||
    path === '/login' ||
    path === '/cadastro' ||
    path === '/cadastro-clinica' ||
    path === '/esqueci-senha' ||
    path === '/redefinir-senha';

  // Páginas públicas de browsing (cliente não-logado pode ver):
  const isPublicBrowse =
    path === '/' || // landing
    path === '/clinicas' || // lista de clínicas (a raiz `/` é a landing pública)
    path.startsWith('/c/') || // detalhes de clínicas e procedimentos
    path.startsWith('/lembrete/') || // confirmação/cancelamento via link do lembrete
    path.startsWith('/retorno/parar/') || // parar de receber os avisos de retorno (link do e-mail)
    path.startsWith('/orcamento/') || // orçamento pelo link (aprovar ou recusar)
    path.startsWith('/pagar/'); // link de pagamento avulso (quem paga não tem login)

  // Endereço antigo /inicio: a cliente logada vai para Minha agenda; o
  // visitante, para a página inicial; a equipe, para a sua área.
  if (path === '/inicio' && !isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  if (!isAuthenticated && !isAuthRoute && !isPublicBrowse) {
    return <Navigate to="/login" replace />;
  }

  if (isAuthenticated) {
    const admin = isAdmin();
    const prof = isProfissional();
    const sa = isSuperAdmin();
    const numClinicas = clinicasAcessiveis.length;

    const homeForRole = () => {
      if (sa) return '/super/clinicas';
      if ((admin || prof) && numClinicas > 1 && !clinicaAtivaId) return '/escolher-clinica';
      if (admin) return '/admin';
      if (prof) return '/profissional/agenda';
      return '/clinicas';
    };

    if (path === '/inicio') {
      return <Navigate to={sa || admin || prof ? homeForRole() : '/agenda'} replace />;
    }

    // O link que confirma o e-mail já abre com a cliente dentro da conta.
    const volta = !sa && !admin && !prof && (path === '/' || isAuthRoute) && path !== '/redefinir-senha' ? lerVolta() : null;
    if (volta) return <Navigate to={volta.from} state={volta.fromState} replace />;

    // Redirect from auth routes when already logged in
    if (isAuthRoute && path !== '/redefinir-senha') {
      return <Navigate to={homeForRole()} replace />;
    }

    // Já logado entrando na raiz (`/`, a landing) → manda para a home do papel:
    // painel, agenda da profissional, super admin ou a lista de clínicas.
    // O toque num aviso sem link abre /?aviso=<id>: a busca vai junto para o sino abrir nele.
    if (path === '/') {
      const aviso = avisoDaBusca(location.search);
      return <Navigate to={{ pathname: homeForRole(), search: aviso ? `?aviso=${aviso}` : '' }} replace />;
    }

    // Admin/profissional/super não são "clientes": ao tocar em "Sou cliente"
    // (/clinicas) voltam para a própria área em vez de cair na tela de usuário.
    if (path === '/clinicas' && (sa || admin || prof)) {
      return <Navigate to={homeForRole()} replace />;
    }

    // /admin/* só para admin (ou super_admin)
    if (path.startsWith('/admin') && !admin && !sa) {
      return <Navigate to={prof ? '/profissional/agenda' : '/clinicas'} replace />;
    }

    // /profissional/* só para profissional/admin (ou super_admin)
    if (path.startsWith('/profissional') && !prof && !admin && !sa) {
      return <Navigate to="/clinicas" replace />;
    }

    // /super/* só para super_admin
    if (path.startsWith('/super') && !sa) {
      return <Navigate to={homeForRole()} replace />;
    }

    // Admin/Profissional sem clínica ativa e com múltiplas: força seletor
    if (
      (admin || prof) &&
      !sa &&
      numClinicas > 1 &&
      !clinicaAtivaId &&
      !path.startsWith('/escolher-clinica') &&
      !isAuthRoute
    ) {
      return <Navigate to="/escolher-clinica" replace />;
    }
  }

  return <>{children}</>;
}
