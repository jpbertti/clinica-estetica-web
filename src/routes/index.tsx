import { createBrowserRouter, Navigate } from 'react-router-dom';
import { RouteGuard } from './guards';

// Layouts
import { UsuarioShell } from '@/components/layouts/UsuarioShell';
import { AdminShell } from '@/components/layouts/AdminShell';
import { ProfissionalShell } from '@/components/layouts/ProfissionalShell';
import { SuperAdminShell } from '@/components/layouts/SuperAdminShell';

// Auth pages
import LoginPage from '@/pages/auth/LoginPage';
import CadastroPage from '@/pages/auth/CadastroPage';
import CadastroClinicaPage from '@/pages/auth/CadastroClinicaPage';
import EsqueciSenhaPage from '@/pages/auth/EsqueciSenhaPage';
import RedefinirSenhaPage from '@/pages/auth/RedefinirSenhaPage';
import ConfirmacaoLogoutPage from '@/pages/auth/ConfirmacaoLogoutPage';

// Cliente / super-admin / escolher-clinica
import ClinicasListPage from '@/pages/cliente/ClinicasListPage';
import EscolherClinicaPage from '@/pages/EscolherClinicaPage';
import SuperClinicasPage from '@/pages/super/SuperClinicasPage';
import SuperClinicaFormPage from '@/pages/super/SuperClinicaFormPage';

// User pages (agora sob /c/:slug/...)
import ServicosPage from '@/pages/usuario/servicos/ServicosPage';
import ServicoDetalhesPage from '@/pages/usuario/servicos/ServicoDetalhesPage';
import PacoteDetalhesPage from '@/pages/usuario/servicos/PacoteDetalhesPage';
import PacoteConfirmacaoPage from '@/pages/usuario/servicos/PacoteConfirmacaoPage';
import PacoteSessaoSelecaoPage from '@/pages/usuario/servicos/PacoteSessaoSelecaoPage';
import AgendaPage from '@/pages/usuario/agenda/AgendaPage';
import AgendamentoPage from '@/pages/usuario/agenda/AgendamentoPage';
import ConfirmacaoAgendamentoPage from '@/pages/usuario/agenda/ConfirmacaoAgendamentoPage';
import DetalhesAgendamentoPage from '@/pages/usuario/agenda/DetalhesAgendamentoPage';
import CancelarAgendamentoPage from '@/pages/usuario/agenda/CancelarAgendamentoPage';
import SucessoCancelamentoPage from '@/pages/usuario/agenda/SucessoCancelamentoPage';
import SucessoManterAgendamentoPage from '@/pages/usuario/agenda/SucessoManterAgendamentoPage';
import SucessoAgendamentoPage from '@/pages/usuario/agenda/SucessoAgendamentoPage';
import ReagendamentoSucessoPage from '@/pages/usuario/agenda/ReagendamentoSucessoPage';
import AvaliarAtendimentoPage from '@/pages/usuario/agenda/AvaliarAtendimentoPage';
import AvaliacaoSucessoPage from '@/pages/usuario/agenda/AvaliacaoSucessoPage';
import PerfilPage from '@/pages/usuario/perfil/PerfilPage';
import MeusPacotesPage from '@/pages/usuario/perfil/MeusPacotesPage';
import MeusProdutosPage from '@/pages/usuario/perfil/MeusProdutosPage';
import AjudaSuportePage from '@/pages/usuario/perfil/AjudaSuportePage';
import HistoricoAvaliacoesPage from '@/pages/usuario/perfil/HistoricoAvaliacoesPage';
import AlterarSenhaPage from '@/pages/usuario/perfil/AlterarSenhaPage';
import NotificacoesPage from '@/pages/usuario/notificacoes/NotificacoesPage';

// Admin pages
import AdminDashboardPage from '@/pages/admin/dashboard/AdminDashboardPage';
import AdminAtividadesPage from '@/pages/admin/dashboard/AdminAtividadesPage';
import AdminAtividadeDetalhesPage from '@/pages/admin/dashboard/AdminAtividadeDetalhesPage';
import AdminAgendamentosPage from '@/pages/admin/agendamentos/AdminAgendamentosPage';
import AdminNovoAgendamentoPage from '@/pages/admin/agendamentos/AdminNovoAgendamentoPage';
import AdminServicosPage from '@/pages/admin/servicos/AdminServicosPage';
import AdminAddProcedimentoPage from '@/pages/admin/servicos/AdminAddProcedimentoPage';
import AdminEditProcedimentoPage from '@/pages/admin/servicos/AdminEditProcedimentoPage';
import AdminGerenciadorPacotesPage from '@/pages/admin/servicos/AdminGerenciadorPacotesPage';
import AdminAddEditPacotePage from '@/pages/admin/servicos/AdminAddEditPacotePage';
import AdminClientesPage from '@/pages/admin/clientes/AdminClientesPage';
import AdminAddClientePage from '@/pages/admin/clientes/AdminAddClientePage';
import AdminDetalhesClientePage from '@/pages/admin/clientes/AdminDetalhesClientePage';
import AdminProfissionaisPage from '@/pages/admin/profissionais/AdminProfissionaisPage';
import AdminAddProfissionalPage from '@/pages/admin/profissionais/AdminAddProfissionalPage';
import AdminEditProfissionalPage from '@/pages/admin/profissionais/AdminEditProfissionalPage';
import AdminVincularServicosPage from '@/pages/admin/profissionais/AdminVincularServicosPage';
import AdminVincularPacotesPage from '@/pages/admin/profissionais/AdminVincularPacotesPage';
import AdminProfessionalLunchPage from '@/pages/admin/profissionais/AdminProfessionalLunchPage';
import AdminProfessionalWorkingHoursPage from '@/pages/admin/profissionais/AdminProfessionalWorkingHoursPage';
import AdminProdutosPage from '@/pages/admin/produtos/AdminProdutosPage';
import AdminAddEditProdutoPage from '@/pages/admin/produtos/AdminAddEditProdutoPage';
import AdminCaixaPage from '@/pages/admin/financeiro/AdminCaixaPage';
import AdminCaixaHistoryPage from '@/pages/admin/financeiro/AdminCaixaHistoryPage';
import AdminConfiguracoesPage from '@/pages/admin/configuracoes/AdminConfiguracoesPage';
import AdminDetalhesPage from '@/pages/admin/configuracoes/AdminDetalhesPage';
import AdminTaxasFinanceirasPage from '@/pages/admin/configuracoes/AdminTaxasFinanceirasPage';
import AdminHorariosPage from '@/pages/admin/configuracoes/AdminHorariosPage';
import AdminGerenciadorPromocoesPage from '@/pages/admin/configuracoes/AdminGerenciadorPromocoesPage';
import AdminRelatoriosPage from '@/pages/admin/relatorios/AdminRelatoriosPage';
import AdminDetalhesRelatorioPage from '@/pages/admin/relatorios/AdminDetalhesRelatorioPage';
import AdminConfirmacaoLogoutPage from '@/pages/admin/auth/AdminConfirmacaoLogoutPage';

// Professional pages
import ProfissionalAgendaPage from '@/pages/profissional/agenda/ProfissionalAgendaPage';
import ProfissionalNovoAgendamentoPage from '@/pages/profissional/agenda/ProfissionalNovoAgendamentoPage';
import ProfissionalRelatoriosPage from '@/pages/profissional/relatorios/ProfissionalRelatoriosPage';
import ProfissionalDetalhesRelatorioPage from '@/pages/profissional/relatorios/ProfissionalDetalhesRelatorioPage';
import ProfissionalPerfilPage from '@/pages/profissional/perfil/ProfissionalPerfilPage';
import ProfissionalConfigAgendaPage from '@/pages/profissional/perfil/ProfissionalConfigAgendaPage';
import ProfissionalNotificacoesPage from '@/pages/profissional/notificacoes/ProfissionalNotificacoesPage';
import ProfissionalConfirmacaoLogoutPage from '@/pages/profissional/auth/ProfissionalConfirmacaoLogoutPage';

const guarded = (el: JSX.Element) => <RouteGuard>{el}</RouteGuard>;

export const router = createBrowserRouter([
// ============ Público / cliente ============
  // Auth
  { path: '/login', element: guarded(<LoginPage />) },
  { path: '/cadastro', element: guarded(<CadastroPage />) },
  { path: '/cadastro-clinica', element: guarded(<CadastroClinicaPage />) },
  { path: '/esqueci-senha', element: guarded(<EsqueciSenhaPage />) },
  { path: '/redefinir-senha', element: guarded(<RedefinirSenhaPage />) },

  // Seletor de clínica (admin/prof multi-clínica)
  { path: '/escolher-clinica', element: guarded(<EscolherClinicaPage />) },

  // ============ Cliente — sob /c/:slug ============
  {
    element: guarded(<UsuarioShell />),
    children: [
      // Lista de clínicas — entrada principal (acessível pela bottom nav)
      { path: '/', element: <ClinicasListPage /> },
      // Serviços (tela principal da clínica) / agendamento
      { path: '/c/:slug', element: <ServicosPage /> },
      { path: '/c/:slug/servicos', element: <ServicosPage /> },
      { path: '/c/:slug/servico-detalhes', element: <ServicoDetalhesPage /> },
      { path: '/c/:slug/pacote-detalhes', element: <PacoteDetalhesPage /> },
      { path: '/c/:slug/pacote-confirmacao', element: <PacoteConfirmacaoPage /> },
      { path: '/c/:slug/pacote-sessao-selecao', element: <PacoteSessaoSelecaoPage /> },
      { path: '/c/:slug/agendamento', element: <AgendamentoPage /> },
      { path: '/c/:slug/confirmacao-agendamento', element: <ConfirmacaoAgendamentoPage /> },
      { path: '/c/:slug/sucesso-agendamento', element: <SucessoAgendamentoPage /> },

      // Áreas do cliente (cross-clínica) — sem slug
      { path: '/agenda', element: <AgendaPage /> },
      { path: '/meus-pacotes', element: <MeusPacotesPage /> },
      { path: '/meus-produtos', element: <MeusProdutosPage /> },
      { path: '/perfil', element: <PerfilPage /> },
      { path: '/notificacoes', element: <NotificacoesPage /> },
      { path: '/historico-avaliacoes', element: <HistoricoAvaliacoesPage /> },
      { path: '/ajuda-suporte', element: <AjudaSuportePage /> },
      { path: '/alterar-senha', element: <AlterarSenhaPage /> },
      { path: '/detalhes-agendamento', element: <DetalhesAgendamentoPage /> },
      { path: '/cancelar-agendamento', element: <CancelarAgendamentoPage /> },
      { path: '/sucesso-cancelamento', element: <SucessoCancelamentoPage /> },
      { path: '/sucesso-manter-agendamento', element: <SucessoManterAgendamentoPage /> },
      { path: '/reagendamento-sucesso', element: <ReagendamentoSucessoPage /> },
      { path: '/avaliar-atendimento', element: <AvaliarAtendimentoPage /> },
      { path: '/avaliar-sucesso', element: <AvaliacaoSucessoPage /> },
      { path: '/confirmacao-logout', element: <ConfirmacaoLogoutPage /> },
    ],
  },

  // ============ ADMIN ============
  {
    element: guarded(<AdminShell />),
    children: [
      { path: '/admin', element: <AdminDashboardPage /> },
      { path: '/admin/atividades', element: <AdminAtividadesPage /> },
      { path: '/admin/atividades/:id', element: <AdminAtividadeDetalhesPage /> },
      { path: '/admin/agendamentos', element: <AdminAgendamentosPage /> },
      { path: '/admin/agendamentos/novo', element: <AdminNovoAgendamentoPage /> },
      { path: '/admin/servicos', element: <AdminServicosPage /> },
      { path: '/admin/servicos/novo', element: <AdminAddProcedimentoPage /> },
      { path: '/admin/servicos/editar/:id', element: <AdminEditProcedimentoPage /> },
      { path: '/admin/servicos/pacotes', element: <AdminGerenciadorPacotesPage /> },
      { path: '/admin/servicos/pacotes/novo', element: <AdminAddEditPacotePage /> },
      { path: '/admin/servicos/pacotes/editar', element: <AdminAddEditPacotePage /> },
      { path: '/admin/clientes', element: <AdminClientesPage /> },
      { path: '/admin/clientes/novo', element: <AdminAddClientePage /> },
      { path: '/admin/clientes/:id', element: <AdminDetalhesClientePage /> },
      { path: '/admin/profissionais', element: <AdminProfissionaisPage /> },
      { path: '/admin/profissionais/novo', element: <AdminAddProfissionalPage /> },
      { path: '/admin/profissionais/editar', element: <AdminEditProfissionalPage /> },
      { path: '/admin/profissionais/vincular', element: <AdminVincularServicosPage /> },
      { path: '/admin/profissionais/vincular-pacotes/:id', element: <AdminVincularPacotesPage /> },
      { path: '/admin/profissionais/almoco/:id', element: <AdminProfessionalLunchPage /> },
      { path: '/admin/profissionais/horarios-trabalho/:id', element: <AdminProfessionalWorkingHoursPage /> },
      { path: '/admin/produtos', element: <AdminProdutosPage /> },
      { path: '/admin/produtos/novo', element: <AdminAddEditProdutoPage /> },
      { path: '/admin/produtos/editar', element: <AdminAddEditProdutoPage /> },
      { path: '/admin/caixa', element: <AdminCaixaPage /> },
      { path: '/admin/caixa/historico', element: <AdminCaixaHistoryPage /> },
      { path: '/admin/configuracoes', element: <AdminConfiguracoesPage /> },
      { path: '/admin/configuracoes/detalhes', element: <AdminDetalhesPage /> },
      { path: '/admin/configuracoes/taxas', element: <AdminTaxasFinanceirasPage /> },
      { path: '/admin/horarios', element: <AdminHorariosPage /> },
      { path: '/admin/promocoes', element: <AdminGerenciadorPromocoesPage /> },
      { path: '/admin/reports-admin', element: <AdminRelatoriosPage /> },
      { path: '/admin/reports-admin/detalhes/:category', element: <AdminDetalhesRelatorioPage /> },
      { path: '/admin/confirmacao-logout', element: <AdminConfirmacaoLogoutPage /> },
    ],
  },

  // ============ PROFISSIONAL ============
  {
    element: guarded(<ProfissionalShell />),
    children: [
      { path: '/profissional', element: <Navigate to="/profissional/agenda" replace /> },
      { path: '/profissional/agenda', element: <ProfissionalAgendaPage /> },
      { path: '/profissional/novo-agendamento', element: <ProfissionalNovoAgendamentoPage /> },
      { path: '/profissional/relatorios', element: <ProfissionalRelatoriosPage /> },
      { path: '/profissional/relatorios/detalhes/:category', element: <ProfissionalDetalhesRelatorioPage /> },
      { path: '/profissional/perfil', element: <ProfissionalPerfilPage /> },
      { path: '/profissional/notificacoes', element: <ProfissionalNotificacoesPage /> },
      { path: '/profissional/gerenciar-agenda', element: <ProfissionalConfigAgendaPage /> },
      { path: '/profissional/clientes/:id', element: <AdminDetalhesClientePage /> },
      { path: '/profissional/confirmacao-logout', element: <ProfissionalConfirmacaoLogoutPage /> },
    ],
  },

  // ============ SUPER-ADMIN ============
  {
    element: guarded(<SuperAdminShell />),
    children: [
      { path: '/super', element: <Navigate to="/super/clinicas" replace /> },
      { path: '/super/clinicas', element: <SuperClinicasPage /> },
      { path: '/super/clinicas/novo', element: <SuperClinicaFormPage /> },
      { path: '/super/clinicas/:id', element: <SuperClinicaFormPage /> },
    ],
  },

  // Legacy /inicio → redireciona pra raiz
  { path: '/inicio', element: <Navigate to="/" replace /> },
  { path: '*', element: <Navigate to="/" replace /> },
]);
