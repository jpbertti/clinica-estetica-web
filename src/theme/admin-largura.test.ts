/**
 * Guarda da largura das telas do admin e do super admin (ver DESIGN.md › Largura das
 * telas do painel). Toda tela usa max-w-6xl (1152px, igual às telas do cliente),
 * seja lista, painel, relatório, detalhe ou formulário. O tipo fica no mapa para
 * saber o que é cada tela.
 * Tela nova entra no mapa abaixo; sem tipo, o teste falha.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');

const LARGURA = { lista: '6xl', painel: '6xl', detalhe: '6xl', formulario: '6xl' } as const;
type Tipo = keyof typeof LARGURA;

/** Telas que não seguem um tipo, com o motivo. */
const LIVRES: Record<string, string> = {
  'admin/agendamentos/AdminAgendamentosPage.tsx': 'a agenda usa a largura toda (colunas por profissional)',
  'admin/BoasVindasPage.tsx': 'tela de resultado (ResultScreen), com largura própria',
  'admin/assinatura/AdminEscolherPlanoPage.tsx': 'fluxo de pagamento em coluna, revisto no 10.28',
};

/** Telas cujo contêiner fica num componente compartilhado. */
const NO_COMPONENTE: Record<string, string> = {
  'admin/agendamentos/AdminNovoAgendamentoPage.tsx': 'components/agenda/NovoAgendamentoForm.tsx',
  'admin/profissionais/AdminVincularPacotesPage.tsx': 'components/common/VincularLista.tsx',
  'admin/profissionais/AdminVincularServicosPage.tsx': 'components/common/VincularLista.tsx',
};

const TIPOS: Record<string, Tipo> = {
  'admin/agendamentos/AdminListaEsperaPage.tsx': 'lista',
  'admin/agendamentos/AdminNovoAgendamentoPage.tsx': 'formulario',
  'admin/assinatura/AdminAssinaturaPage.tsx': 'painel',
  'admin/clientes/AdminAddClientePage.tsx': 'formulario',
  'admin/clientes/AdminClientesPage.tsx': 'lista',
  'admin/clientes/AdminDetalhesClientePage.tsx': 'detalhe',
  'admin/clientes/AdminImportarClientesPage.tsx': 'detalhe',
  'admin/clientes/AdminBuscaLotePage.tsx': 'lista',
  'admin/clientes/AnamneseFichaPage.tsx': 'formulario',
  'admin/clientes/EvolucaoPage.tsx': 'formulario',
  'admin/clientes/OrientacoesAtendimentoPage.tsx': 'detalhe',
  'admin/clientes/FotoSessaoPage.tsx': 'detalhe',
  'admin/clientes/TermoAssinarPage.tsx': 'formulario',
  'admin/configuracoes/AdminConfiguracoesPage.tsx': 'painel',
  'admin/configuracoes/AdminDadosClinicaPage.tsx': 'formulario',
  'admin/configuracoes/AdminDetalhesPage.tsx': 'formulario',
  'admin/configuracoes/AdminFidelidadePage.tsx': 'formulario',
  'admin/configuracoes/AdminGerenciadorPromocoesPage.tsx': 'formulario',
  'admin/configuracoes/AdminHorariosPage.tsx': 'formulario',
  'admin/configuracoes/AdminNfsePage.tsx': 'formulario',
  'admin/configuracoes/AdminPagamentosPage.tsx': 'formulario',
  'admin/configuracoes/AdminTaxasFinanceirasPage.tsx': 'formulario',
  'admin/dashboard/AdminAtividadeDetalhesPage.tsx': 'detalhe',
  'admin/dashboard/AdminAtividadesPage.tsx': 'lista',
  'admin/dashboard/AdminDashboardDetalhePage.tsx': 'detalhe',
  'admin/dashboard/AdminDashboardPage.tsx': 'painel',
  'admin/financeiro/AdminCaixaHistoryPage.tsx': 'lista',
  'admin/financeiro/AdminDespesaFormPage.tsx': 'formulario',
  'admin/financeiro/AdminFinanceiroPage.tsx': 'lista',
  'admin/retornos/AdminRetornosPage.tsx': 'lista',
  'admin/aniversarios/AdminAniversariosPage.tsx': 'lista',
  'admin/orcamentos/AdminOrcamentosPage.tsx': 'lista',
  'admin/orcamentos/AdminOrcamentoPage.tsx': 'detalhe',
  'admin/orcamentos/AdminOrcamentoFormPage.tsx': 'formulario',
  'admin/linksPagamento/AdminLinksPagamentoPage.tsx': 'lista',
  'admin/linksPagamento/AdminLinkPagamentoPage.tsx': 'detalhe',
  'admin/linksPagamento/AdminLinkPagamentoFormPage.tsx': 'formulario',
  'admin/cupons/AdminCuponsPage.tsx': 'lista',
  'admin/fotos/AdminFotosPage.tsx': 'lista',
  'admin/cupons/AdminCupomPage.tsx': 'detalhe',
  'admin/cupons/AdminCupomFormPage.tsx': 'formulario',
  'admin/insumos/AdminInsumosPage.tsx': 'lista',
  'admin/insumos/AdminInsumoPage.tsx': 'detalhe',
  'admin/insumos/AdminInsumoFormPage.tsx': 'formulario',
  'admin/financeiro/AdminCaixaPage.tsx': 'painel',
  'admin/lembretes/AdminLembretesPage.tsx': 'lista',
  'admin/modelos/ModeloFichaEditorPage.tsx': 'formulario',
  'admin/modelos/ModeloOrientacaoEditorPage.tsx': 'formulario',
  'admin/modelos/ModeloTermoEditorPage.tsx': 'formulario',
  'admin/modelos/ModelosFichaPage.tsx': 'lista',
  'admin/modelos/ModelosOrientacaoPage.tsx': 'lista',
  'admin/modelos/ModelosTermoPage.tsx': 'lista',
  'admin/produtos/AdminAddEditProdutoPage.tsx': 'formulario',
  'admin/produtos/AdminProdutosPage.tsx': 'lista',
  'admin/profissionais/AdminAddProfissionalPage.tsx': 'formulario',
  'admin/profissionais/AdminEditProfissionalPage.tsx': 'formulario',
  'admin/profissionais/AdminProfessionalLunchPage.tsx': 'formulario',
  'admin/profissionais/AdminProfessionalWorkingHoursPage.tsx': 'formulario',
  'admin/profissionais/AdminProfissionaisPage.tsx': 'lista',
  'admin/profissionais/AdminVincularPacotesPage.tsx': 'formulario',
  'admin/profissionais/AdminVincularServicosPage.tsx': 'formulario',
  'admin/relatorios/AdminDetalhesRelatorioPage.tsx': 'detalhe',
  'admin/relatorios/AdminRelatoriosPage.tsx': 'lista',
  'admin/servicos/AdminAddEditPacotePage.tsx': 'formulario',
  'admin/servicos/AdminAddProcedimentoPage.tsx': 'formulario',
  'admin/servicos/AdminEditProcedimentoPage.tsx': 'formulario',
  'admin/servicos/AdminServicosPage.tsx': 'lista',
  'super/SuperClientesPage.tsx': 'lista',
  'super/SuperClinicaFormPage.tsx': 'formulario',
  'super/SuperClinicasPage.tsx': 'lista',
  'super/SuperCuponsPage.tsx': 'lista',
  'super/SuperDashboardPage.tsx': 'painel',
  'super/SuperMensalidadesPage.tsx': 'lista',
};

function telas(dir: string): string[] {
  return readdirSync(path.join(SRC, 'pages', dir)).flatMap((nome) => {
    const rel = `${dir}/${nome}`;
    if (statSync(path.join(SRC, 'pages', rel)).isDirectory()) return telas(rel);
    return nome.endsWith('Page.tsx') ? [rel] : [];
  });
}

const ARQUIVOS = [...telas('admin'), ...telas('super')];
const CLASSES = /className="([^"]*)"/g;

function classesDe(arquivo: string): string[] {
  return [...readFileSync(path.join(SRC, arquivo), 'utf-8').matchAll(CLASSES)].map((m) => m[1]);
}

/** Contêiner de página: "mx-auto w-full max-w-X" (nessa ordem, no começo da className). */
const conteiner = (c: string) => c.match(/^mx-auto w-full max-w-(\S+)/)?.[1];

describe('telas do painel: uma largura só (max-w-6xl)', () => {
  it('acha as telas', () => {
    expect(ARQUIVOS.length).toBeGreaterThan(50);
  });

  it('toda tela tem um tipo (ou está nas livres, com motivo)', () => {
    const semTipo = ARQUIVOS.filter((a) => !(a in TIPOS) && !(a in LIVRES));
    expect(semTipo, 'ponha a tela nova no mapa TIPOS deste teste').toEqual([]);
    const sobrando = [...Object.keys(TIPOS), ...Object.keys(LIVRES)].filter((a) => !ARQUIVOS.includes(a));
    expect(sobrando, 'tela apagada ou renomeada: tire do mapa').toEqual([]);
  });

  it.each(Object.entries(TIPOS))('%s usa a largura de %s', (tela, tipo) => {
    const arquivo = NO_COMPONENTE[tela] ?? `pages/${tela}`;
    const classes = classesDe(arquivo);
    const larguras = classes.map(conteiner).filter(Boolean);
    expect(larguras.length, `${arquivo}: falta o contêiner "mx-auto w-full max-w-${LARGURA[tipo]}"`).toBeGreaterThan(0);
    // Carregando, erro e vazio usam a mesma largura da tela pronta.
    expect(new Set(larguras), arquivo).toEqual(new Set([LARGURA[tipo]]));
    // O jeito antigo ("mx-auto max-w-3xl" no topo) não volta.
    const antigos = classes.filter((c) => /^mx-auto max-w-/.test(c));
    expect(antigos, `${arquivo}: use "mx-auto w-full max-w-${LARGURA[tipo]}"`).toEqual([]);
  });
});

// Área da profissional, link do orçamento da cliente e escolha de clínica:
// a mesma largura do painel. A agenda da profissional usa a largura toda.
const OUTRAS = [
  ...telas('profissional').filter((a) => !a.startsWith('profissional/agenda/')),
  'publico/OrcamentoPublicoPage.tsx',
  'EscolherClinicaPage.tsx',
];
const CONTEINER_QUALQUER = /^mx-auto (?:w-full )?max-w-(\S+)/;

describe('profissional, orçamento da cliente e escolha de clínica: max-w-6xl', () => {
  it('acha as telas', () => {
    expect(OUTRAS.length).toBeGreaterThan(6);
  });

  it.each(OUTRAS)('%s usa mx-auto w-full max-w-6xl', (tela) => {
    const classes = classesDe(`pages/${tela}`);
    const larguras = classes.map((c) => c.match(CONTEINER_QUALQUER)?.[1]).filter(Boolean);
    expect(larguras.length, `${tela}: falta o contêiner`).toBeGreaterThan(0);
    expect(new Set(larguras), tela).toEqual(new Set(['6xl']));
    expect(classes.filter((c) => /^mx-auto max-w-/.test(c)), `${tela}: use "mx-auto w-full max-w-6xl"`).toEqual([]);
  });
});
