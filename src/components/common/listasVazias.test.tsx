// Listas vazias: cada uma com o ícone ilustrado combinado com o usuário (24/12).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = path.resolve(__dirname, '../../..');
const ler = (f: string) => readFileSync(path.join(RAIZ, f), 'utf8');

/** Arquivo → ícones das listas vazias dele. */
const LISTAS: Record<string, string[]> = {
  'src/components/admin/PendingAppointmentsCard.tsx': ['vazio-agenda'],
  'src/components/agenda/NovoAgendamentoForm.tsx': ['vazio-procedimentos', 'vazio-clientes'],
  'src/components/agenda/ReagendarModal.tsx': ['vazio-agenda'],
  'src/components/common/AtividadesScreen.tsx': ['historico'],
  'src/components/common/UserNotificationsModal.tsx': ['vazio-notificacoes'],
  'src/components/dialogs/ClientPickerModal.tsx': ['vazio-clientes'],
  'src/components/dialogs/SwitchProfessionalDialog.tsx': ['vazio-profissionais'],
  'src/components/super/ClinicMembersSection.tsx': ['vazio-profissionais'],
  'src/features/agenda/AgendaConteudo.tsx': ['vazio-agenda'],
  'src/features/anamnese/components/ProntuarioList.tsx': ['vazio-fichas-admin'],
  'src/features/aniversarios/AbaAniversariantes.tsx': ['aniversario'],
  'src/features/clientes/FidelidadeCliente.tsx': ['vazio-fidelidade'],
  'src/features/clientes/ListasCliente.tsx': ['vazio-agenda', 'vazio-sacola', 'vazio-pacotes', 'vazio-avaliacoes'],
  'src/features/cuponsClinica/RelatorioCuponsView.tsx': ['cupom'],
  'src/features/evolucao/EvolucoesLista.tsx': ['minha-evolucao'],
  'src/features/financeiro/AReceberLista.tsx': ['dinheiro'],
  'src/features/financeiro/ComissoesFechamento.tsx': ['comissao-atendimentos'],
  'src/features/fotos/components/FotosList.tsx': ['vazio-fotos'],
  'src/features/horarios/HorariosUI.tsx': ['vazio-agenda'],
  'src/features/insumos/RelatorioMargemView.tsx': ['vazio-relatorio'],
  'src/features/lgpd/AcessosProntuario.tsx': ['vazio-fichas-admin'],
  'src/features/linksPagamento/LinksPagamentoCliente.tsx': ['link-pagamento'],
  'src/features/orcamentos/ConversaoView.tsx': ['orcamentos'],
  'src/features/orcamentos/OrcamentosCliente.tsx': ['orcamentos'],
  'src/features/orientacoes/OrientacoesCliente.tsx': ['orientacao-pos-atendimento'],
  'src/features/relatorios/RelatorioUI.tsx': ['vazio-relatorio'],
  'src/features/servicos/BuscaServicos.tsx': ['vazio-procedimentos'],
  'src/features/termos/components/TermosList.tsx': ['vazio-termos'],
  'src/pages/EscolherClinicaPage.tsx': ['clinicas'],
  'src/pages/admin/agendamentos/AdminListaEsperaPage.tsx': ['vazio-lista-espera'],
  'src/pages/admin/clientes/AdminClientesPage.tsx': ['vazio-clientes'],
  'src/pages/admin/clientes/EvolucaoPage.tsx': ['minha-evolucao'],
  'src/pages/admin/configuracoes/AdminFidelidadePage.tsx': ['vazio-fidelidade'],
  'src/pages/admin/configuracoes/AdminGerenciadorPromocoesPage.tsx': ['promocao'],
  'src/pages/admin/configuracoes/AdminNfsePage.tsx': ['nfe'],
  'src/pages/admin/cupons/AdminCuponsPage.tsx': ['cupom'],
  'src/pages/admin/dashboard/AdminAtividadesPage.tsx': ['historico'],
  'src/pages/admin/dashboard/AdminDashboardDetalhePage.tsx': ['vazio-relatorio'],
  'src/pages/admin/dashboard/AdminDashboardPage.tsx': ['vazio-relatorio'],
  'src/pages/admin/financeiro/AdminCaixaHistoryPage.tsx': ['vazio-movimentos'],
  'src/pages/admin/financeiro/AdminCaixaPage.tsx': ['vazio-movimentos'],
  'src/pages/admin/financeiro/AdminFinanceiroPage.tsx': ['vazio-movimentos'],
  'src/pages/admin/lembretes/AdminLembretesPage.tsx': ['whatsapp'],
  'src/pages/admin/linksPagamento/AdminLinksPagamentoPage.tsx': ['link-pagamento'],
  'src/pages/admin/modelos/ModelosFichaPage.tsx': ['vazio-fichas-admin'],
  'src/pages/admin/modelos/ModelosOrientacaoPage.tsx': ['orientacao-pos-atendimento'],
  'src/pages/admin/modelos/ModelosTermoPage.tsx': ['vazio-termos'],
  'src/pages/admin/orcamentos/AdminOrcamentosPage.tsx': ['orcamentos'],
  'src/pages/admin/produtos/AdminProdutosPage.tsx': ['vazio-produtos', 'vazio-movimentos'],
  'src/pages/admin/profissionais/AdminProfissionaisPage.tsx': ['vazio-profissionais'],
  'src/pages/admin/relatorios/AdminDetalhesRelatorioPage.tsx': ['vazio-relatorio', 'comissao-atendimentos'],
  'src/pages/admin/retornos/AdminRetornosPage.tsx': ['retorno-cliente'],
  'src/pages/admin/servicos/AdminAddEditPacotePage.tsx': ['vazio-procedimentos'],
  'src/pages/admin/servicos/AdminServicosPage.tsx': ['vazio-categorias', 'vazio-procedimentos', 'vazio-pacotes'],
  'src/pages/cliente/ClinicasListPage.tsx': ['favorito', 'clinicas'],
  'src/pages/profissional/inicio/ProfissionalHomePage.tsx': ['vazio-agenda'],
  'src/pages/profissional/perfil/ProfissionalComissoesPage.tsx': ['comissao-atendimentos'],
  'src/pages/profissional/relatorios/ProfissionalDetalhesRelatorioPage.tsx': ['vazio-relatorio', 'dinheiro'],
  'src/pages/super/SuperClientesPage.tsx': ['vazio-clientes'],
  'src/pages/super/SuperClinicasPage.tsx': ['clinicas'],
  'src/pages/super/SuperCuponsPage.tsx': ['cupom'],
  'src/pages/super/SuperDashboardPage.tsx': ['vazio-relatorio'],
  'src/pages/super/SuperMensalidadesPage.tsx': ['vazio-relatorio'],
  'src/pages/usuario/agenda/AgendaPage.tsx': ['vazio-agenda'],
  'src/pages/usuario/agenda/AgendamentoPage.tsx': ['sem-profissional', 'profissional'],
  'src/pages/usuario/agenda/OpcoesPagamentoPage.tsx': ['vazio-agenda'],
  'src/pages/usuario/perfil/ClienteFidelidadePage.tsx': ['vazio-fidelidade'],
  'src/pages/usuario/perfil/HistoricoAvaliacoesPage.tsx': ['vazio-avaliacoes'],
  'src/pages/usuario/perfil/MeusOrcamentosPage.tsx': ['orcamentos'],
  'src/pages/usuario/perfil/MeusPacotesPage.tsx': ['vazio-pacotes'],
  'src/pages/usuario/perfil/MeusProdutosPage.tsx': ['vazio-produtos'],
  'src/pages/usuario/perfil/MeusTermosPage.tsx': ['vazio-termos'],
  'src/pages/usuario/perfil/MinhasEvolucoesPage.tsx': ['minha-evolucao'],
  'src/pages/usuario/perfil/MinhasFichasPage.tsx': ['vazio-fichas-cliente'],
  'src/pages/usuario/perfil/MinhasFotosPage.tsx': ['vazio-fotos'],
  'src/pages/usuario/perfil/MinhasOrientacoesPage.tsx': ['orientacao-pos-atendimento'],
  'src/pages/usuario/perfil/PedidosClinicasPage.tsx': ['clinicas'],
  'src/pages/usuario/servicos/PacoteConfirmacaoPage.tsx': ['sem-profissional'],
};

/** O bloco <EmptyState ...> que tem este texto (chave de tradução ou texto). */
function blocoCom(fonte: string, trecho: string): string {
  const i = fonte.indexOf(trecho);
  expect(i, trecho).toBeGreaterThan(-1);
  const ini = fonte.lastIndexOf('<EmptyState', i);
  return fonte.slice(ini, i + trecho.length + 200);
}

describe('listas vazias ilustradas', () => {
  it.each(Object.entries(LISTAS))('%s', (arquivo, nomes) => {
    const fonte = ler(arquivo);
    for (const nome of nomes) expect(fonte, nome).toContain(`iconeSistema('${nome}')`);
    // nenhuma lista vazia destes arquivos fica sem ícone (a caixa padrão)
    const semIcone = [...fonte.matchAll(/<EmptyState\b(?:[^>]|=>)*?\/?>/g)].filter((b) => !/icon=/.test(b[0]));
    expect(semIcone.map((b) => b[0].slice(0, 80)), arquivo).toEqual(
      semIcone.filter((b) => /humanizeError|loadError|Erro|erro|naoEncontrad|notFound/.test(b[0])).map((b) => b[0].slice(0, 80)),
    );
  });

  it('as trocas pedidas: atividade recente e super com vazio-relatorio, sacola, favorito, sem-profissional e profissional', () => {
    const ic = (arquivo: string, trecho: string) => blocoCom(ler(arquivo), trecho).match(/icon=\{([^}]*)\}/)?.[1] ?? '';
    const constante = (arquivo: string, nome: string) =>
      ler(arquivo).match(new RegExp(`const (\\w+) = iconeSistema\\('${nome}'\\)`))?.[1];
    const casos: [string, string, string][] = [
      ['src/pages/admin/dashboard/AdminDashboardPage.tsx', "t('painel.noActivity')", 'vazio-relatorio'],
      ['src/features/clientes/ListasCliente.tsx', "'clienteDetalhe.noProducts'", 'vazio-sacola'],
      ['src/pages/cliente/ClinicasListPage.tsx', "'listaClinicas.semFavoritas'", 'favorito'],
      ['src/pages/usuario/servicos/PacoteConfirmacaoPage.tsx', "'appCliente.pkgc.noProfs'", 'sem-profissional'],
      ['src/pages/usuario/agenda/AgendamentoPage.tsx', "t('reserva.noProfs')", 'sem-profissional'],
      ['src/pages/usuario/agenda/AgendamentoPage.tsx', "'reserva.selectProfShort'", 'profissional'],
      ['src/pages/super/SuperDashboardPage.tsx', "'superPainel.empty'", 'vazio-relatorio'],
      ['src/pages/super/SuperMensalidadesPage.tsx', "'mensalidades.empty'", 'vazio-relatorio'],
    ];
    for (const [arquivo, trecho, nome] of casos) expect(ic(arquivo, trecho), `${arquivo} ${trecho}`).toContain(`<${constante(arquivo, nome)} />`);
  });
});
