import { Suspense, lazy, useState, type ComponentType, type JSX, type ReactNode } from 'react';
import { LembreLoader } from '@/components/common/LembreLoader';
import { LimiteDaPagina } from '@/components/common/LimiteDaPagina';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { RootLayout } from './RootLayout';
import { gravarSessao, lerSessao } from '@/lib/armazenamento';
import { iniciarSessao } from '@/lib/sessao';
import { appInstalado, temSessaoSalva } from '@/lib/expiracaoSessao';

/** Troca de tela: a estrela da marca (só aparece se demorar mais de 300ms). */
function PageLoader() {
  return <LembreLoader />;
}

/**
 * Importa um chunk com auto-recuperação: se o `import()` falhar (ex.: bundle
 * antigo removido após um deploy), recarrega a página UMA vez para buscar o
 * index/assets novos — em vez de o `<Suspense>` ficar girando pra sempre.
 * Janela de 10s evita loop quando o chunk está realmente quebrado (aí o
 * ErrorBoundary da rota assume).
 */
function importWithReload<M>(factory: () => Promise<M>): () => Promise<M> {
  return () =>
    factory().catch((err) => {
      // Sem internet, recarregar só trocaria a tela por uma página em branco (T-07).
      if (navigator.onLine === false) throw err;
      // Sem sessionStorage não dá para evitar o loop: não recarrega e propaga o erro.
      const last = Number(lerSessao('chunkReloadAt') || 0);
      if (Date.now() - last > 10_000 && gravarSessao('chunkReloadAt', String(Date.now()))) {
        window.location.reload();
        return new Promise<M>(() => {}); // segura até recarregar
      }
      throw err;
    });
}

/**
 * `lazy` que aceita uma segunda tentativa: o do React guarda a falha para sempre.
 * Quem montar depois de uma falha pega um pedido novo. A escolha fica acima do
 * Suspense: abaixo, o React a refaria a cada espera e a falha nunca apareceria.
 */
function lazyDeNovo<P extends object>(carregar: () => Promise<{ default: ComponentType<P> }>, className?: string) {
  const novo = () =>
    lazy(async () => {
      try {
        return await carregar();
      } catch (e) {
        atual = novo();
        throw e;
      }
    }) as unknown as ComponentType<P>;
  let atual = novo();
  return function Pedaco(props: P) {
    const [Tela] = useState(() => atual);
    return (
      <Suspense fallback={<PageLoader />}>{className ? <div className={className}><Tela {...props} /></div> : <Tela {...props} />}</Suspense>
    );
  };
}

/**
 * Guardas e layouts das áreas com login, num pedaço à parte: trazem a loja de
 * login e o Supabase, que a landing não baixa na primeira carga (auditoria
 * 12/12, 10.26). Só montam depois que a sessão foi lida. Fora da landing, o
 * main.tsx já espera os dois antes de desenhar.
 */
const carregarComSessao = importWithReload(() =>
  Promise.all([import('./comSessao'), iniciarSessao()]).then(([m]) => m),
);
type ComSessao = Awaited<ReturnType<typeof carregarComSessao>>;

function comSessao<K extends keyof ComSessao>(nome: K) {
  const C = lazyDeNovo<{ children?: ReactNode; perm?: string }>(() =>
    carregarComSessao().then((m) => ({ default: m[nome] as ComponentType<{ children?: ReactNode; perm?: string }> })),
  );
  return C;
}

const RouteGuard = comSessao('RouteGuard') as (p: { children: ReactNode }) => JSX.Element;
const PermissaoGuard = comSessao('PermissaoGuard') as (p: { perm: string; children: ReactNode }) => JSX.Element;
const UsuarioShell = comSessao('UsuarioShell');
const AdminShell = comSessao('AdminShell');
const ProfissionalShell = comSessao('ProfissionalShell');
const SuperAdminShell = comSessao('SuperAdminShell');

/** Carrega a página sob demanda (code-splitting) e envolve em Suspense. */
function lazyPage(factory: () => Promise<{ default: ComponentType<unknown> }>): JSX.Element {
  // Troca de tela: subida curta + aparecer (DESIGN.md › Movimento).
  const C = lazyDeNovo(importWithReload(factory) as () => Promise<{ default: ComponentType }>, 'anim-page');
  return (
    <LimiteDaPagina>
      <C />
    </LimiteDaPagina>
  );
}

/** Igual a lazyPage, mas também aplica a guarda de rota (páginas de topo). */
const guardedLazy = (factory: () => Promise<{ default: ComponentType<unknown> }>): JSX.Element => (
  <RouteGuard>{lazyPage(factory)}</RouteGuard>
);

/**
 * Raiz do site: o visitante vê a landing, sem baixar o login nem o Supabase.
 * Com login salvo, passa pelo guard, que leva cada um para a sua área (painel,
 * agenda da profissional ou lista de clínicas). No app instalado (PWA) a landing
 * não aparece: sem login, abre direto no /login (o manifest já abre lá).
 */
function Raiz({ pagina }: { pagina: JSX.Element }) {
  if (temSessaoSalva()) return <RouteGuard>{pagina}</RouteGuard>;
  if (appInstalado()) return <Navigate to="/login" replace />;
  return pagina;
}
const raizDoSite = (factory: () => Promise<{ default: ComponentType<unknown> }>): JSX.Element => (
  <Raiz pagina={lazyPage(factory)} />
);

export const router = createBrowserRouter([
  {
    // Layout raiz (sem path) — só para manter o título da aba sincronizado.
    element: <RootLayout />,
    children: [
  // ============ Público / cliente ============
  // Auth
  { path: '/login', element: guardedLazy(() => import('@/pages/auth/LoginPage')) },
  { path: '/cadastro', element: guardedLazy(() => import('@/pages/auth/CadastroPage')) },
  { path: '/cadastro-clinica', element: guardedLazy(() => import('@/pages/auth/CadastroClinicaPage')) },
  { path: '/esqueci-senha', element: guardedLazy(() => import('@/pages/auth/EsqueciSenhaPage')) },
  { path: '/redefinir-senha', element: guardedLazy(() => import('@/pages/auth/RedefinirSenhaPage')) },
  { path: '/verificar-codigo', element: guardedLazy(() => import('@/pages/auth/VerificarCodigoPage')) },

  // Páginas legais (públicas, sem guarda — acessíveis logado ou não)
  { path: '/privacidade', element: lazyPage(() => import('@/pages/legal/PoliticaPrivacidadePage')) },
  { path: '/termos', element: lazyPage(() => import('@/pages/legal/TermosUsoPage')) },
  { path: '/termos-clinica', element: lazyPage(() => import('@/pages/legal/TermosClinicaPage')) },
  { path: '/dpa', element: lazyPage(() => import('@/pages/legal/AcordoDadosPage')) },
  { path: '/status', element: lazyPage(() => import('@/pages/status/StatusPage')) },

  // Landing page de marketing (raiz do site; quem tem login vai para a sua área).
  { path: '/', element: raizDoSite(() => import('@/pages/landing/LandingNovaPage')) },
  { path: '/nova', element: <Navigate to="/" replace /> },

  // Seletor de clínica (admin/prof multi-clínica)
  { path: '/escolher-clinica', element: guardedLazy(() => import('@/pages/EscolherClinicaPage')) },

  // Página pública de confirmação/cancelamento (aberta pelo link do lembrete WhatsApp)
  { path: '/lembrete/:token', element: guardedLazy(() => import('@/pages/publico/LembreteAcaoPage')) },
  // Parar (ou voltar a) receber os avisos de retorno de uma clínica (link do e-mail)
  { path: '/retorno/parar/:token', element: guardedLazy(() => import('@/pages/publico/RetornoPararPage')) },
  // Orçamento pelo link (aprovar ou recusar sem login)
  { path: '/orcamento/:token', element: guardedLazy(() => import('@/pages/publico/OrcamentoPublicoPage')) },
  { path: '/pagar/:token', element: guardedLazy(() => import('@/pages/publico/PagarLinkPage')) },

  // ============ Cliente — sob /c/:slug ============
  {
    element: <RouteGuard><UsuarioShell /></RouteGuard>,
    children: [
      { path: '/clinicas', element: lazyPage(() => import('@/pages/cliente/ClinicasListPage')) },
      { path: '/c/:slug', element: lazyPage(() => import('@/pages/usuario/servicos/ServicosPage')) },
      { path: '/c/:slug/servicos', element: lazyPage(() => import('@/pages/usuario/servicos/ServicosPage')) },
      { path: '/c/:slug/servico-detalhes', element: lazyPage(() => import('@/pages/usuario/servicos/ServicoDetalhesPage')) },
      { path: '/c/:slug/pacote-detalhes', element: lazyPage(() => import('@/pages/usuario/servicos/PacoteDetalhesPage')) },
      { path: '/c/:slug/pacote-confirmacao', element: lazyPage(() => import('@/pages/usuario/servicos/PacoteConfirmacaoPage')) },
      { path: '/c/:slug/pacote-sessao-selecao', element: lazyPage(() => import('@/pages/usuario/servicos/PacoteSessaoSelecaoPage')) },
      { path: '/c/:slug/agendamento', element: lazyPage(() => import('@/pages/usuario/agenda/AgendamentoPage')) },
      { path: '/c/:slug/confirmacao-agendamento', element: lazyPage(() => import('@/pages/usuario/agenda/ConfirmacaoAgendamentoPage')) },
      { path: '/c/:slug/opcoes-pagamento', element: lazyPage(() => import('@/pages/usuario/agenda/OpcoesPagamentoPage')) },
      { path: '/c/:slug/checkout', element: lazyPage(() => import('@/pages/usuario/agenda/CheckoutPage')) },
      { path: '/c/:slug/sucesso-agendamento', element: lazyPage(() => import('@/pages/usuario/agenda/SucessoAgendamentoPage')) },

      // Áreas do cliente (cross-clínica) — sem slug
      { path: '/agenda', element: lazyPage(() => import('@/pages/usuario/agenda/AgendaPage')) },
      { path: '/meus-pacotes', element: lazyPage(() => import('@/pages/usuario/perfil/MeusPacotesPage')) },
      { path: '/meus-produtos', element: lazyPage(() => import('@/pages/usuario/perfil/MeusProdutosPage')) },
      { path: '/fidelidade', element: lazyPage(() => import('@/pages/usuario/perfil/ClienteFidelidadePage')) },
      { path: '/perfil', element: lazyPage(() => import('@/pages/usuario/perfil/PerfilPage')) },
      { path: '/pedidos-clinicas', element: lazyPage(() => import('@/pages/usuario/perfil/PedidosClinicasPage')) },
      { path: '/historico-avaliacoes', element: lazyPage(() => import('@/pages/usuario/perfil/HistoricoAvaliacoesPage')) },
      { path: '/ajuda-suporte', element: lazyPage(() => import('@/pages/usuario/perfil/AjudaSuportePage')) },
      { path: '/alterar-senha', element: lazyPage(() => import('@/pages/usuario/perfil/AlterarSenhaPage')) },
      { path: '/verificacao-duas-etapas', element: lazyPage(() => import('@/pages/usuario/perfil/DuasEtapasPage')) },
      { path: '/detalhes-agendamento', element: lazyPage(() => import('@/pages/usuario/agenda/DetalhesAgendamentoPage')) },
      { path: '/checkout', element: lazyPage(() => import('@/pages/usuario/agenda/CheckoutPage')) },
      { path: '/minha-ficha/:fichaId', element: lazyPage(() => import('@/pages/usuario/agenda/ClienteFichaPage')) },
      { path: '/minhas-fichas', element: lazyPage(() => import('@/pages/usuario/perfil/MinhasFichasPage')) },
      { path: '/meu-termo/:termoId', element: lazyPage(() => import('@/pages/usuario/agenda/ClienteTermoPage')) },
      { path: '/meus-termos', element: lazyPage(() => import('@/pages/usuario/perfil/MeusTermosPage')) },
      { path: '/minha-foto/:sessaoId', element: lazyPage(() => import('@/pages/usuario/agenda/ClienteFotoPage')) },
      { path: '/minhas-fotos', element: lazyPage(() => import('@/pages/usuario/perfil/MinhasFotosPage')) },
      { path: '/minhas-evolucoes', element: lazyPage(() => import('@/pages/usuario/perfil/MinhasEvolucoesPage')) },
      { path: '/minhas-orientacoes', element: lazyPage(() => import('@/pages/usuario/perfil/MinhasOrientacoesPage')) },
      { path: '/minhas-orientacoes/:id', element: lazyPage(() => import('@/pages/usuario/perfil/MinhaOrientacaoPage')) },
      { path: '/meus-orcamentos', element: lazyPage(() => import('@/pages/usuario/perfil/MeusOrcamentosPage')) },
      { path: '/cancelar-agendamento', element: lazyPage(() => import('@/pages/usuario/agenda/CancelarAgendamentoPage')) },
      { path: '/sucesso-cancelamento', element: lazyPage(() => import('@/pages/usuario/agenda/SucessoCancelamentoPage')) },
      { path: '/sucesso-manter-agendamento', element: lazyPage(() => import('@/pages/usuario/agenda/SucessoManterAgendamentoPage')) },
      { path: '/reagendamento-sucesso', element: lazyPage(() => import('@/pages/usuario/agenda/ReagendamentoSucessoPage')) },
      { path: '/avaliar-atendimento', element: lazyPage(() => import('@/pages/usuario/agenda/AvaliarAtendimentoPage')) },
      { path: '/avaliar-sucesso', element: lazyPage(() => import('@/pages/usuario/agenda/AvaliacaoSucessoPage')) },
      { path: '/confirmacao-logout', element: lazyPage(() => import('@/pages/auth/ConfirmacaoLogoutPage')) },
    ],
  },

  // ============ ADMIN ============
  {
    element: <RouteGuard><AdminShell /></RouteGuard>,
    children: [
      { path: '/admin', element: lazyPage(() => import('@/pages/admin/dashboard/AdminDashboardPage')) },
      { path: '/admin/boas-vindas', element: lazyPage(() => import('@/pages/admin/BoasVindasPage')) },
      { path: '/admin/dashboard/detalhes/:metric', element: lazyPage(() => import('@/pages/admin/dashboard/AdminDashboardDetalhePage')) },
      { path: '/admin/atividades', element: lazyPage(() => import('@/pages/admin/dashboard/AdminAtividadesPage')) },
      { path: '/admin/atividades/:id', element: lazyPage(() => import('@/pages/admin/dashboard/AdminAtividadeDetalhesPage')) },
      { path: '/admin/agendamentos', element: lazyPage(() => import('@/pages/admin/agendamentos/AdminAgendamentosPage')) },
      { path: '/admin/agendamentos/novo', element: lazyPage(() => import('@/pages/admin/agendamentos/AdminNovoAgendamentoPage')) },
      { path: '/admin/retornos', element: lazyPage(() => import('@/pages/admin/retornos/AdminRetornosPage')) },
      { path: '/admin/aniversarios', element: lazyPage(() => import('@/pages/admin/aniversarios/AdminAniversariosPage')) },
      { path: '/admin/orcamentos', element: lazyPage(() => import('@/pages/admin/orcamentos/AdminOrcamentosPage')) },
      { path: '/admin/orcamentos/novo', element: lazyPage(() => import('@/pages/admin/orcamentos/AdminOrcamentoFormPage')) },
      { path: '/admin/orcamentos/:id', element: lazyPage(() => import('@/pages/admin/orcamentos/AdminOrcamentoPage')) },
      { path: '/admin/orcamentos/:id/editar', element: lazyPage(() => import('@/pages/admin/orcamentos/AdminOrcamentoFormPage')) },
      { path: '/admin/links-pagamento', element: lazyPage(() => import('@/pages/admin/linksPagamento/AdminLinksPagamentoPage')) },
      { path: '/admin/links-pagamento/novo', element: lazyPage(() => import('@/pages/admin/linksPagamento/AdminLinkPagamentoFormPage')) },
      { path: '/admin/links-pagamento/:id', element: lazyPage(() => import('@/pages/admin/linksPagamento/AdminLinkPagamentoPage')) },
      { path: '/admin/cupons', element: lazyPage(() => import('@/pages/admin/cupons/AdminCuponsPage')) },
      { path: '/admin/cupons/novo', element: lazyPage(() => import('@/pages/admin/cupons/AdminCupomFormPage')) },
      { path: '/admin/cupons/:id', element: lazyPage(() => import('@/pages/admin/cupons/AdminCupomPage')) },
      { path: '/admin/cupons/:id/editar', element: lazyPage(() => import('@/pages/admin/cupons/AdminCupomFormPage')) },
      { path: '/admin/lista-espera', element: lazyPage(() => import('@/pages/admin/agendamentos/AdminListaEsperaPage')) },
      { path: '/admin/lembretes', element: lazyPage(() => import('@/pages/admin/lembretes/AdminLembretesPage')) },
      { path: '/admin/servicos', element: lazyPage(() => import('@/pages/admin/servicos/AdminServicosPage')) },
      { path: '/admin/servicos/novo', element: lazyPage(() => import('@/pages/admin/servicos/AdminAddProcedimentoPage')) },
      { path: '/admin/servicos/editar/:id', element: lazyPage(() => import('@/pages/admin/servicos/AdminEditProcedimentoPage')) },
      { path: '/admin/servicos/pacotes', element: <Navigate to="/admin/servicos?aba=pacotes" replace /> },
      { path: '/admin/servicos/pacotes/novo', element: lazyPage(() => import('@/pages/admin/servicos/AdminAddEditPacotePage')) },
      { path: '/admin/servicos/pacotes/editar', element: lazyPage(() => import('@/pages/admin/servicos/AdminAddEditPacotePage')) },
      { path: '/admin/clientes', element: lazyPage(() => import('@/pages/admin/clientes/AdminClientesPage')) },
      { path: '/admin/clientes/novo', element: lazyPage(() => import('@/pages/admin/clientes/AdminAddClientePage')) },
      { path: '/admin/clientes/importar', element: lazyPage(() => import('@/pages/admin/clientes/AdminImportarClientesPage')) },
      { path: '/admin/clientes/:id', element: lazyPage(() => import('@/pages/admin/clientes/AdminDetalhesClientePage')) },
      { path: '/admin/clientes/:id/anamnese/:fichaId', element: lazyPage(() => import('@/pages/admin/clientes/AnamneseFichaPage')) },
      { path: '/admin/fotos', element: lazyPage(() => import('@/pages/admin/fotos/AdminFotosPage')) },
      { path: '/admin/modelos-ficha', element: lazyPage(() => import('@/pages/admin/modelos/ModelosFichaPage')) },
      { path: '/admin/modelos-ficha/:modeloId', element: lazyPage(() => import('@/pages/admin/modelos/ModeloFichaEditorPage')) },
      { path: '/admin/modelos-termo', element: lazyPage(() => import('@/pages/admin/modelos/ModelosTermoPage')) },
      { path: '/admin/modelos-termo/:modeloId', element: lazyPage(() => import('@/pages/admin/modelos/ModeloTermoEditorPage')) },
      { path: '/admin/modelos-orientacao', element: lazyPage(() => import('@/pages/admin/modelos/ModelosOrientacaoPage')) },
      { path: '/admin/modelos-orientacao/:modeloId', element: lazyPage(() => import('@/pages/admin/modelos/ModeloOrientacaoEditorPage')) },
      { path: '/admin/clientes/:id/termo/:termoId', element: lazyPage(() => import('@/pages/admin/clientes/TermoAssinarPage')) },
      { path: '/admin/clientes/:id/foto/:sessaoId', element: lazyPage(() => import('@/pages/admin/clientes/FotoSessaoPage')) },
      { path: '/admin/clientes/:id/evolucao/:agendamentoId', element: lazyPage(() => import('@/pages/admin/clientes/EvolucaoPage')) },
      { path: '/admin/clientes/:id/orientacoes/:agendamentoId', element: lazyPage(() => import('@/pages/admin/clientes/OrientacoesAtendimentoPage')) },
      { path: '/admin/clientes/lote', element: lazyPage(() => import('@/pages/admin/clientes/AdminBuscaLotePage')) },
      { path: '/admin/profissionais', element: lazyPage(() => import('@/pages/admin/profissionais/AdminProfissionaisPage')) },
      { path: '/admin/profissionais/novo', element: lazyPage(() => import('@/pages/admin/profissionais/AdminAddProfissionalPage')) },
      { path: '/admin/profissionais/editar', element: lazyPage(() => import('@/pages/admin/profissionais/AdminEditProfissionalPage')) },
      { path: '/admin/profissionais/vincular', element: lazyPage(() => import('@/pages/admin/profissionais/AdminVincularServicosPage')) },
      { path: '/admin/profissionais/vincular/:id', element: lazyPage(() => import('@/pages/admin/profissionais/AdminVincularServicosPage')) },
      { path: '/admin/profissionais/vincular-pacotes/:id', element: lazyPage(() => import('@/pages/admin/profissionais/AdminVincularPacotesPage')) },
      { path: '/admin/profissionais/almoco/:id', element: lazyPage(() => import('@/pages/admin/profissionais/AdminProfessionalLunchPage')) },
      { path: '/admin/profissionais/horarios-trabalho/:id', element: lazyPage(() => import('@/pages/admin/profissionais/AdminProfessionalWorkingHoursPage')) },
      { path: '/admin/produtos', element: lazyPage(() => import('@/pages/admin/produtos/AdminProdutosPage')) },
      { path: '/admin/produtos/novo', element: lazyPage(() => import('@/pages/admin/produtos/AdminAddEditProdutoPage')) },
      { path: '/admin/produtos/editar', element: lazyPage(() => import('@/pages/admin/produtos/AdminAddEditProdutoPage')) },
      { path: '/admin/insumos', element: lazyPage(() => import('@/pages/admin/insumos/AdminInsumosPage')) },
      { path: '/admin/insumos/novo', element: lazyPage(() => import('@/pages/admin/insumos/AdminInsumoFormPage')) },
      { path: '/admin/insumos/:id', element: lazyPage(() => import('@/pages/admin/insumos/AdminInsumoPage')) },
      { path: '/admin/insumos/:id/editar', element: lazyPage(() => import('@/pages/admin/insumos/AdminInsumoFormPage')) },
      { path: '/admin/caixa', element: lazyPage(() => import('@/pages/admin/financeiro/AdminCaixaPage')) },
      { path: '/admin/caixa/historico', element: lazyPage(() => import('@/pages/admin/financeiro/AdminCaixaHistoryPage')) },
      { path: '/admin/financeiro', element: lazyPage(() => import('@/pages/admin/financeiro/AdminFinanceiroPage')) },
      { path: '/admin/financeiro/despesas/nova', element: lazyPage(() => import('@/pages/admin/financeiro/AdminDespesaFormPage')) },
      { path: '/admin/financeiro/despesas/editar', element: lazyPage(() => import('@/pages/admin/financeiro/AdminDespesaFormPage')) },
      { path: '/admin/configuracoes', element: lazyPage(() => import('@/pages/admin/configuracoes/AdminConfiguracoesPage')) },
      { path: '/admin/configuracoes/dados', element: lazyPage(() => import('@/pages/admin/configuracoes/AdminDadosClinicaPage')) },
      { path: '/admin/configuracoes/detalhes', element: lazyPage(() => import('@/pages/admin/configuracoes/AdminDetalhesPage')) },
      { path: '/admin/configuracoes/taxas', element: lazyPage(() => import('@/pages/admin/configuracoes/AdminTaxasFinanceirasPage')) },
      { path: '/admin/configuracoes/nfse', element: lazyPage(() => import('@/pages/admin/configuracoes/AdminNfsePage')) },
      { path: '/admin/configuracoes/pagamentos', element: lazyPage(() => import('@/pages/admin/configuracoes/AdminPagamentosPage')) },
      { path: '/admin/horarios', element: lazyPage(() => import('@/pages/admin/configuracoes/AdminHorariosPage')) },
      { path: '/admin/promocoes', element: lazyPage(() => import('@/pages/admin/configuracoes/AdminGerenciadorPromocoesPage')) },
      { path: '/admin/fidelidade', element: lazyPage(() => import('@/pages/admin/configuracoes/AdminFidelidadePage')) },
      { path: '/admin/assinatura', element: lazyPage(() => import('@/pages/admin/assinatura/AdminAssinaturaPage')) },
      { path: '/admin/assinatura/planos', element: lazyPage(() => import('@/pages/admin/assinatura/AdminEscolherPlanoPage')) },
      { path: '/admin/reports-admin', element: lazyPage(() => import('@/pages/admin/relatorios/AdminRelatoriosPage')) },
      { path: '/admin/reports-admin/detalhes/:category', element: lazyPage(() => import('@/pages/admin/relatorios/AdminDetalhesRelatorioPage')) },
      { path: '/admin/confirmacao-logout', element: lazyPage(() => import('@/pages/auth/ConfirmacaoLogoutPage')) },
    ],
  },

  // ============ PROFISSIONAL ============
  {
    element: <RouteGuard><ProfissionalShell /></RouteGuard>,
    children: [
      { path: '/profissional', element: <Navigate to="/profissional/inicio" replace /> },
      { path: '/profissional/inicio', element: lazyPage(() => import('@/pages/profissional/inicio/ProfissionalHomePage')) },
      { path: '/profissional/agenda', element: lazyPage(() => import('@/pages/profissional/agenda/ProfissionalAgendaPage')) },
      { path: '/profissional/caixa', element: <PermissaoGuard perm="caixa">{lazyPage(() => import('@/pages/admin/financeiro/AdminCaixaPage'))}</PermissaoGuard> },
      { path: '/profissional/caixa/historico', element: <PermissaoGuard perm="caixa">{lazyPage(() => import('@/pages/admin/financeiro/AdminCaixaHistoryPage'))}</PermissaoGuard> },
      { path: '/profissional/financeiro', element: <PermissaoGuard perm="financeiro">{lazyPage(() => import('@/pages/admin/financeiro/AdminFinanceiroPage'))}</PermissaoGuard> },
      { path: '/profissional/financeiro/despesas/nova', element: <PermissaoGuard perm="financeiro">{lazyPage(() => import('@/pages/admin/financeiro/AdminDespesaFormPage'))}</PermissaoGuard> },
      { path: '/profissional/financeiro/despesas/editar', element: <PermissaoGuard perm="financeiro">{lazyPage(() => import('@/pages/admin/financeiro/AdminDespesaFormPage'))}</PermissaoGuard> },
      { path: '/profissional/clientes', element: <PermissaoGuard perm="clientes">{lazyPage(() => import('@/pages/admin/clientes/AdminClientesPage'))}</PermissaoGuard> },
      { path: '/profissional/clientes/novo', element: <PermissaoGuard perm="clientes">{lazyPage(() => import('@/pages/admin/clientes/AdminAddClientePage'))}</PermissaoGuard> },
      { path: '/profissional/retornos', element: <PermissaoGuard perm="clientes">{lazyPage(() => import('@/pages/admin/retornos/AdminRetornosPage'))}</PermissaoGuard> },
      { path: '/profissional/aniversarios', element: <PermissaoGuard perm="clientes">{lazyPage(() => import('@/pages/admin/aniversarios/AdminAniversariosPage'))}</PermissaoGuard> },
      // Orçamentos: toda profissional monta os dela (sem permissão nova; a RLS filtra).
      { path: '/profissional/orcamentos', element: lazyPage(() => import('@/pages/admin/orcamentos/AdminOrcamentosPage')) },
      { path: '/profissional/orcamentos/novo', element: lazyPage(() => import('@/pages/admin/orcamentos/AdminOrcamentoFormPage')) },
      { path: '/profissional/orcamentos/:id', element: lazyPage(() => import('@/pages/admin/orcamentos/AdminOrcamentoPage')) },
      { path: '/profissional/orcamentos/:id/editar', element: lazyPage(() => import('@/pages/admin/orcamentos/AdminOrcamentoFormPage')) },
      // Links de pagamento: só com Financeiro (o banco confere de novo).
      { path: '/profissional/links-pagamento', element: <PermissaoGuard perm="financeiro">{lazyPage(() => import('@/pages/admin/linksPagamento/AdminLinksPagamentoPage'))}</PermissaoGuard> },
      { path: '/profissional/links-pagamento/novo', element: <PermissaoGuard perm="financeiro">{lazyPage(() => import('@/pages/admin/linksPagamento/AdminLinkPagamentoFormPage'))}</PermissaoGuard> },
      { path: '/profissional/links-pagamento/:id', element: lazyPage(() => import('@/pages/admin/linksPagamento/AdminLinkPagamentoPage')) },
      { path: '/profissional/cupons', element: <PermissaoGuard perm="financeiro">{lazyPage(() => import('@/pages/admin/cupons/AdminCuponsPage'))}</PermissaoGuard> },
      { path: '/profissional/cupons/novo', element: <PermissaoGuard perm="financeiro">{lazyPage(() => import('@/pages/admin/cupons/AdminCupomFormPage'))}</PermissaoGuard> },
      { path: '/profissional/cupons/:id', element: <PermissaoGuard perm="financeiro">{lazyPage(() => import('@/pages/admin/cupons/AdminCupomPage'))}</PermissaoGuard> },
      { path: '/profissional/cupons/:id/editar', element: <PermissaoGuard perm="financeiro">{lazyPage(() => import('@/pages/admin/cupons/AdminCupomFormPage'))}</PermissaoGuard> },
      { path: '/profissional/lista-espera', element: <PermissaoGuard perm="lista_espera">{lazyPage(() => import('@/pages/admin/agendamentos/AdminListaEsperaPage'))}</PermissaoGuard> },
      { path: '/profissional/produtos', element: <PermissaoGuard perm="vender_produtos">{lazyPage(() => import('@/pages/admin/produtos/AdminProdutosPage'))}</PermissaoGuard> },
      { path: '/profissional/insumos', element: <PermissaoGuard perm="estoque">{lazyPage(() => import('@/pages/admin/insumos/AdminInsumosPage'))}</PermissaoGuard> },
      { path: '/profissional/insumos/novo', element: <PermissaoGuard perm="estoque">{lazyPage(() => import('@/pages/admin/insumos/AdminInsumoFormPage'))}</PermissaoGuard> },
      { path: '/profissional/insumos/:id', element: <PermissaoGuard perm="estoque">{lazyPage(() => import('@/pages/admin/insumos/AdminInsumoPage'))}</PermissaoGuard> },
      { path: '/profissional/insumos/:id/editar', element: <PermissaoGuard perm="estoque">{lazyPage(() => import('@/pages/admin/insumos/AdminInsumoFormPage'))}</PermissaoGuard> },
      { path: '/profissional/novo-agendamento', element: lazyPage(() => import('@/pages/profissional/agenda/ProfissionalNovoAgendamentoPage')) },
      { path: '/profissional/relatorios', element: lazyPage(() => import('@/pages/profissional/relatorios/ProfissionalRelatoriosPage')) },
      { path: '/profissional/relatorios/detalhes/:category', element: lazyPage(() => import('@/pages/profissional/relatorios/ProfissionalDetalhesRelatorioPage')) },
      { path: '/profissional/perfil', element: lazyPage(() => import('@/pages/profissional/perfil/ProfissionalPerfilPage')) },
      { path: '/profissional/comissoes', element: lazyPage(() => import('@/pages/profissional/perfil/ProfissionalComissoesPage')) },
      { path: '/profissional/gerenciar-agenda', element: lazyPage(() => import('@/pages/profissional/perfil/ProfissionalConfigAgendaPage')) },
      { path: '/profissional/alterar-senha', element: lazyPage(() => import('@/pages/usuario/perfil/AlterarSenhaPage')) },
      { path: '/profissional/verificacao-duas-etapas', element: lazyPage(() => import('@/pages/usuario/perfil/DuasEtapasPage')) },
      { path: '/profissional/clientes/:id', element: lazyPage(() => import('@/pages/admin/clientes/AdminDetalhesClientePage')) },
      { path: '/profissional/clientes/:id/anamnese/:fichaId', element: lazyPage(() => import('@/pages/admin/clientes/AnamneseFichaPage')) },
      { path: '/profissional/modelos-ficha', element: lazyPage(() => import('@/pages/admin/modelos/ModelosFichaPage')) },
      { path: '/profissional/modelos-ficha/:modeloId', element: lazyPage(() => import('@/pages/admin/modelos/ModeloFichaEditorPage')) },
      { path: '/profissional/modelos-termo', element: lazyPage(() => import('@/pages/admin/modelos/ModelosTermoPage')) },
      { path: '/profissional/modelos-termo/:modeloId', element: lazyPage(() => import('@/pages/admin/modelos/ModeloTermoEditorPage')) },
      { path: '/profissional/modelos-orientacao', element: lazyPage(() => import('@/pages/admin/modelos/ModelosOrientacaoPage')) },
      { path: '/profissional/modelos-orientacao/:modeloId', element: lazyPage(() => import('@/pages/admin/modelos/ModeloOrientacaoEditorPage')) },
      { path: '/profissional/clientes/:id/termo/:termoId', element: lazyPage(() => import('@/pages/admin/clientes/TermoAssinarPage')) },
      { path: '/profissional/clientes/:id/foto/:sessaoId', element: lazyPage(() => import('@/pages/admin/clientes/FotoSessaoPage')) },
      { path: '/profissional/clientes/:id/evolucao/:agendamentoId', element: lazyPage(() => import('@/pages/admin/clientes/EvolucaoPage')) },
      { path: '/profissional/clientes/:id/orientacoes/:agendamentoId', element: lazyPage(() => import('@/pages/admin/clientes/OrientacoesAtendimentoPage')) },
      { path: '/profissional/confirmacao-logout', element: lazyPage(() => import('@/pages/auth/ConfirmacaoLogoutPage')) },
    ],
  },

  // ============ SUPER-ADMIN ============
  {
    element: <RouteGuard><SuperAdminShell /></RouteGuard>,
    children: [
      { path: '/super', element: <Navigate to="/super/dashboard" replace /> },
      { path: '/super/dashboard', element: lazyPage(() => import('@/pages/super/SuperDashboardPage')) },
      { path: '/super/clinicas', element: lazyPage(() => import('@/pages/super/SuperClinicasPage')) },
      { path: '/super/clinicas/novo', element: lazyPage(() => import('@/pages/super/SuperClinicaFormPage')) },
      { path: '/super/clinicas/:id', element: lazyPage(() => import('@/pages/super/SuperClinicaFormPage')) },
      { path: '/super/clientes', element: lazyPage(() => import('@/pages/super/SuperClientesPage')) },
      { path: '/super/mensalidades', element: lazyPage(() => import('@/pages/super/SuperMensalidadesPage')) },
      { path: '/super/cupons', element: lazyPage(() => import('@/pages/super/SuperCuponsPage')) },
    ],
  },

  // Endereço antigo /inicio: o RouteGuard manda para a tela certa de cada um.
  { path: '/inicio', element: <RouteGuard><Navigate to="/" replace /></RouteGuard> },
  { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
