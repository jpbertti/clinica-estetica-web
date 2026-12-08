/**
 * Guarda das telas do admin e da profissional no celular (ver DESIGN.md › Admin e profissional no celular).
 * Cada tela redesenhada na etapa 4 entra aqui.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const ler = (rel: string) => readFileSync(path.join(SRC, rel), 'utf-8');

const PAINEL = 'pages/admin/dashboard/AdminDashboardPage.tsx';
// Agenda do admin e da profissional: uma tela só (item 7.4).
const AGENDA_ARQUIVOS = ['features/agenda/AgendaScreen.tsx', 'features/agenda/AgendaControles.tsx', 'features/agenda/AgendaConteudo.tsx', 'features/agenda/DialogosAgenda.tsx', 'features/agenda/useAgenda.ts'];
const AGENDA_VIEWS = 'components/agenda/AgendaViews.tsx';
const CLIENTES = 'pages/admin/clientes/AdminClientesPage.tsx';
// Ficha da cliente: a página compõe; abas, listas e diálogos em features/clientes (item 7.4).
const FICHA_ARQUIVOS = [
  'pages/admin/clientes/AdminDetalhesClientePage.tsx',
  'features/clientes/InfoCliente.tsx',
  'features/clientes/ListasCliente.tsx',
  'features/clientes/ModaisCliente.tsx',
  'features/clientes/FidelidadeCliente.tsx',
];
/** Telas em vários arquivos: a guarda lê juntas. */
const TELAS_MULTIPLAS: [string, string[]][] = [
  ['features/agenda/*', AGENDA_ARQUIVOS],
  ['ficha da cliente', FICHA_ARQUIVOS],
];
const CAIXA = 'pages/admin/financeiro/AdminCaixaPage.tsx';
const CAIXA_HIST = 'pages/admin/financeiro/AdminCaixaHistoryPage.tsx';
const ADD_CLIENTE = 'pages/admin/clientes/AdminAddClientePage.tsx';
const FORM_SERVICO = 'components/admin/ProcedimentoForm.tsx';
const FORM_PROF = 'components/admin/ProfissionalForm.tsx';
const EDIT_PROF = 'pages/admin/profissionais/AdminEditProfissionalPage.tsx';
const FORM_PRODUTO = 'pages/admin/produtos/AdminAddEditProdutoPage.tsx';
const FORM_PACOTE = 'pages/admin/servicos/AdminAddEditPacotePage.tsx';
const INICIO_PROF = 'pages/profissional/inicio/ProfissionalHomePage.tsx';
const RELATORIOS_PROF = 'pages/profissional/relatorios/ProfissionalRelatoriosPage.tsx';
const RELATORIO_DET_PROF = 'pages/profissional/relatorios/ProfissionalDetalhesRelatorioPage.tsx';
const PERFIL_PROF = 'pages/profissional/perfil/ProfissionalPerfilPage.tsx';
const RELATORIO_UI = 'features/relatorios/RelatorioUI.tsx';
const RELATORIO_DET_ADMIN = 'pages/admin/relatorios/AdminDetalhesRelatorioPage.tsx';
const NOVO_AGENDAMENTO = 'components/agenda/NovoAgendamentoForm.tsx';
const REDESENHADAS = [PAINEL, ...AGENDA_ARQUIVOS, CLIENTES, ...FICHA_ARQUIVOS, CAIXA, CAIXA_HIST, ADD_CLIENTE, FORM_SERVICO, FORM_PROF, EDIT_PROF, FORM_PRODUTO, FORM_PACOTE, NOVO_AGENDAMENTO, INICIO_PROF, RELATORIOS_PROF, PERFIL_PROF];

describe('admin e profissional no celular', () => {
  it('cartões usam bg-bg-card, nunca bg-white', () => {
    const com = REDESENHADAS.filter((f) => /\bbg-white(?![\w/-])/.test(ler(f)));
    expect(com, `bg-white some no modo escuro: ${com.join(', ')}`).toEqual([]);
  });

  it('seções com sobretítulo + Playfair', () => {
    // Agenda e ficha da cliente são telas em vários arquivos: contam juntas.
    const partes = TELAS_MULTIPLAS.flatMap(([, fs]) => fs);
    const telas: [string, string][] = [
      ...REDESENHADAS.filter((f) => !partes.includes(f)).map((f): [string, string] => [f, ler(f)]),
      ...TELAS_MULTIPLAS.map(([nome, fs]): [string, string] => [nome, fs.map(ler).join('\n')]),
    ];
    const sem = telas
      .filter(([, s]) => !/className="eyebrow"/.test(s) || !/<h2 className="[^"]*font-display/.test(s))
      .map(([f]) => f);
    expect(sem, `Seção sem .eyebrow + título Playfair: ${sem.join(', ')}`).toEqual([]);
  });

  it('Painel: título "Painel", pendentes em linha e grades de 3 colunas', () => {
    const s = ler(PAINEL);
    expect(/<PageHeader\b[^>]*title=\{t\('navegacao\.painel'\)\}/.test(s), 'Painel usa PageHeader com nav.painel').toBe(true);
    expect(/<PendingAppointmentsCard\b[^>]*variant="row"/.test(s), 'Pendentes como aviso em linha').toBe(true);
    expect((s.match(/grid grid-cols-3/g) ?? []).length, 'Indicadores e ações em 3 colunas').toBeGreaterThanOrEqual(2);
  });

  it('Início da profissional: título "Início", pendentes em linha, ações em 3 colunas', () => {
    const s = ler(INICIO_PROF);
    expect(/<PageHeader\b[^>]*title=\{t\('navegacao\.inicio'\)\}/.test(s), 'Início usa PageHeader com nav.inicio').toBe(true);
    expect(/<PendingAppointmentsCard\b[^>]*variant="row"/.test(s), 'Pendentes como aviso em linha').toBe(true);
    expect(/grid grid-cols-3 gap-3/.test(s), 'Ações em 3 colunas').toBe(true);
    expect(/profissional\.home\.hello/.test(s), 'Sem saudação no topo').toBe(false);
  });

  it('Relatórios da profissional: título "Relatórios", sem subtítulo, listas em cartão único', () => {
    const s = ler(RELATORIOS_PROF);
    expect(/<PageHeader\b[^>]*title=\{t\('navegacao\.relatorios'\)\}/.test(s), 'Usa PageHeader com nav.relatorios').toBe(true);
    expect(/subtitle=/.test(s), 'Sem subtítulo').toBe(false);
    expect(/<MenuList\b/.test(s), 'Relatórios em MenuList (cartão único dividido)').toBe(true);
    expect(/font-display text-base/.test(s), 'Nome do relatório em Inter, não Playfair').toBe(false);
  });

  it('Relatório detalhado da profissional: título curto, período e exportar numa linha, Financeiro no molde do Painel', () => {
    const s = ler(RELATORIO_DET_PROF);
    expect(/title=\{tr\(CATEGORY_SHORT_KEYS\[/.test(s), 'Título curto (reldet.short.*)').toBe(true);
    expect(/<PageHeader\b[^>]*subtitle=/.test(s), 'Sem subtítulo com as datas').toBe(false);
    expect(/className="icon-btn"[^>]*aria-label=\{tr\('relatorioDetalhe\.exportCsv'\)\}/.test(s), 'Exportar como ícone').toBe(true);
    const fin = s.slice(s.indexOf('function FinancialView'), s.indexOf('function', s.indexOf('function FinancialView') + 10));
    expect(/<Destaque\b/.test(fin), 'Financeiro abre com o cartão escuro').toBe(true);
    expect(/<Secao\b/.test(fin), 'Seções com sobretítulo + título').toBe(true);
    expect(/<Card\b/.test(fin), 'Financeiro sem os cartões antigos').toBe(false);
  });

  it('Financeiro x Comissões da profissional: bruto num, comissão no outro, dia a dia em barras', () => {
    const s = ler(RELATORIO_DET_PROF);
    const fin = s.slice(s.indexOf('function FinancialView'), s.indexOf('function CommissionView'));
    const com = s.slice(s.indexOf('function CommissionView'), s.indexOf('// ====== Operacional'));
    expect(/receitaBrutaTotal/.test(fin), 'Financeiro mostra o valor bruto').toBe(true);
    expect(/report\.receitaTotal/.test(fin), 'Financeiro não repete a comissão').toBe(false);
    expect(/pctAtendimentos/.test(com) && /aReceber/.test(com) && /produtos/.test(com), 'Comissões: percentuais, a receber e produtos').toBe(true);
    expect(/<LineChart/.test(s), 'Dia a dia em barras, não em linha').toBe(false);
  });

  it('Operacional (profissional e admin): cartão escuro, taxas em lista, "Faltas" e % no formato do idioma', () => {
    const s = ler(RELATORIO_UI);
    const op = s.slice(s.indexOf('function OperationalView'), s.indexOf('// ====== Pico'));
    expect(/<Destaque\b/.test(op), 'Abre com o cartão escuro').toBe(true);
    expect(/<Stat\b/.test(op), 'Sem os cartões de número soltos').toBe(false);
    expect(/relatorioDetalhe\.noShow'/.test(op), 'Diz "Faltas", não "No-show"').toBe(false);
    expect(/toFixed\(/.test(op), 'Porcentagem com toLocaleString, não toFixed').toBe(false);
  });

  it('Horário de pico: cartão escuro, eixo inteiro, dourado só sem empate', () => {
    const s = ler(RELATORIO_UI);
    const pico = s.slice(s.indexOf('function PeakTimeView'), s.indexOf('export function ListaVendas'));
    expect(/<Destaque\b/.test(pico), 'Abre com o cartão escuro').toBe(true);
    expect((pico.match(/<GraficoBarras(?:(?!\/>)[\s\S])*?\binteiros\b/g) ?? []).length, 'Eixo sem 1,5 atendimento').toBe(2);
    expect(/destacaHora && /.test(pico) && /destacaDia && /.test(pico), 'Dourado só quando algo se destaca').toBe(true);
    expect(/<Card\b/.test(pico), 'Sem os cartões antigos').toBe(false);
  });

  it.each([
    ['ServiceSalesView', '// ====== Vendas de Produtos'],
    ['ProductSalesView', 'function ListaVendas'],
  ])('Vendas (%s): cartão escuro e lista de cartão único, sem tabela', (vista, fim) => {
    const s = ler(RELATORIO_DET_PROF);
    const v = s.slice(s.indexOf(`function ${vista}`), s.indexOf(fim));
    expect(/<Destaque\b/.test(v), 'Abre com o cartão escuro').toBe(true);
    expect(/<ListaVendas\b/.test(v), 'Itens em ListaVendas').toBe(true);
    expect(/value=\{moeda\(comissaoTotal\)\}/.test(v), 'Número grande é a comissão').toBe(true);
    expect(/<table\b/.test(v), 'Sem tabela (vaza no celular)').toBe(false);
  });

  it('Relatório detalhado do admin: molde da profissional, sem tabelas', () => {
    const s = ler(RELATORIO_DET_ADMIN);
    expect(/title=\{t\(CATEGORY_SHORT_KEY\[/.test(s), 'Título curto').toBe(true);
    expect(/<PageHeader\b[^>]*subtitle=/.test(s), 'Sem subtítulo com as datas').toBe(false);
    expect(/<table\b/.test(s), 'Sem tabela (vaza no celular)').toBe(false);
    expect(/<Stat\b/.test(s), 'Sem os cartões de número soltos').toBe(false);
    expect((s.match(/<Destaque\b/g) ?? []).length, 'Cada vista abre com o cartão escuro').toBeGreaterThanOrEqual(5);
    expect(/from '@\/features\/relatorios\/RelatorioUI'/.test(s), 'Usa as peças do relatório da profissional').toBe(true);
  });

  it('Atividades e detalhe: sem subtítulo nem cartão no filtro, seções com sobretítulo', () => {
    const lista = ler('pages/admin/dashboard/AdminAtividadesPage.tsx');
    const det = ler('pages/admin/dashboard/AdminAtividadeDetalhesPage.tsx');
    expect(/<PageHeader\b[^>]*subtitle=/.test(lista), 'Atividades sem subtítulo').toBe(false);
    expect(/<Card\b/.test(lista) || /<Card\b/.test(det), 'Sem o Card antigo').toBe(false);
    expect(/<ActivityRow\b/.test(lista), 'Mesma linha de atividade do Painel').toBe(true);
    expect(/<Secao\b/.test(lista) && /<Secao\b/.test(det), 'Seções com sobretítulo + título').toBe(true);
    expect(/type="date"/.test(lista), 'Período no filtro padrão, não em campos de data soltos').toBe(false);
  });

  it('Perfil da profissional: título "Perfil", sem cartão na foto, sobretítulo nos dados, atalhos em grupos', () => {
    const s = ler(PERFIL_PROF);
    expect(/<PageHeader\b[^>]*title=\{t\('navegacao\.perfil'\)\}/.test(s), 'PageHeader com nav.perfil').toBe(true);
    expect(/<Card\b/.test(s), 'Foto e dados sem o Card antigo').toBe(false);
    expect(/bg-soft-green/.test(s), 'Sem ícone em quadrado ao lado do título').toBe(false);
    expect((s.match(/<MenuList grupo=/g) ?? []).length, 'Atalhos em 3 grupos').toBe(3);
    expect(/<Pencil\b/.test(s), 'Editar sem lápis, como na cliente').toBe(false);
  });

  it('Agenda: título "Agenda", abas, sem calendário expandido, lista no celular', () => {
    const s = AGENDA_ARQUIVOS.map(ler).join('\n');
    expect(/<PageHeader\s+title=\{tr\('navegacao\.agenda'\)\}/.test(s), 'Agenda usa PageHeader com nav.agenda').toBe(true);
    expect(/<PageHeader\b[^>]*subtitle=/.test(s), 'Agenda sem subtítulo').toBe(false);
    expect(/<Tabs<ViewMode>/.test(s), 'Vistas como abas Tabs').toBe(true);
    expect(/grid-cols-7/.test(s), 'Calendário "Abrir calendário" não volta').toBe(false);
    expect(/matchMedia\?\.\('\(min-width: 768px\)'\)\.matches \? 'grid' : 'list'/.test(s), 'Celular abre na Lista').toBe(true);
    expect(/className="num [^"]*">\{horaMin\(date\)\}/.test(ler(AGENDA_VIEWS)), 'Horários em .num').toBe(true);
    expect(/clienteAvatar/.test(ler(AGENDA_VIEWS)), 'Atendimento sem foto da cliente').toBe(false);
  });

  it.each([
    ['pages/admin/agendamentos/AdminAgendamentosPage.tsx', 'admin'],
    ['pages/profissional/agenda/ProfissionalAgendaPage.tsx', 'profissional'],
  ])('Agenda: %s é só a casca da AgendaScreen', (arquivo, escopo) => {
    expect(ler(arquivo)).toContain(`<AgendaScreen escopo="${escopo}" />`);
  });

  it('Clientes: sem subtítulo, sem recarregar, contagem no título', () => {
    const s = ler(CLIENTES);
    expect(/<PageHeader\b[^>]*subtitle=/.test(s), 'Clientes sem subtítulo').toBe(false);
    expect(/RotateCcw/.test(s), 'Sem botão de recarregar').toBe(false);
    expect(/appCliente\.countMany/.test(s), 'Título da lista com a contagem').toBe(true);
  });

  it('Listas em cartões: Clientes, Profissionais, Produtos e Lista de espera iguais', () => {
    const LISTAS = [
      CLIENTES,
      'pages/admin/profissionais/AdminProfissionaisPage.tsx',
      'pages/admin/produtos/AdminProdutosPage.tsx',
      'pages/admin/agendamentos/AdminListaEsperaPage.tsx',
      'pages/admin/servicos/AdminServicosPage.tsx',
    ];
    for (const f of LISTAS) {
      const s = ler(f);
      expect(/<ItemCard\b/.test(s) && /<ItemGrid>/.test(s), `${f}: usa ItemCard + ItemGrid`).toBe(true);
      expect(/mx-auto max-w-3xl/.test(s), `${f}: ocupa a largura toda`).toBe(false);
      expect(/<PageHeader\b[^>]*subtitle=/.test(s), `${f}: sem subtítulo`).toBe(false);
      expect(/<select[^>]*>\s*<option value="todos"/.test(s), `${f}: filtro em chips, não em select`).toBe(false);
    }
    expect(/fade-x/.test(ler('components/common/ItemCard.tsx')), 'Chips rolam com fade-x').toBe(true);
  });

  it('Ficha da cliente: nome só no título, telefone formatado, histórico', () => {
    const s = FICHA_ARQUIVOS.map(ler).join('\n');
    expect(/<h2[^>]*>\{client\.nomeCompleto\}/.test(s), 'Nome não se repete abaixo do título').toBe(false);
    expect(/mascaraTelefone\(client\.telefone\)/.test(s), 'Telefone formatado').toBe(true);
    expect(/clienteDetalhe\.history/.test(s), 'Agendamentos como Histórico').toBe(true);
  });

  it('Caixa: sem subtítulo, ações logo abaixo do saldo, sem cartões de métrica', () => {
    const s = ler(CAIXA);
    expect(/<PageHeader\b[^>]*subtitle=/.test(s), 'Caixa sem subtítulo').toBe(false);
    expect(/MetricCard/.test(s), 'Métricas viraram lista Entradas e saídas').toBe(false);
    const saldo = s.indexOf("t('caixa.expectedBalance')");
    const fechar = s.indexOf("t('caixa.closeCash')");
    const fluxo = s.indexOf("t('caixa.flowTitle')");
    expect(saldo > -1 && saldo < fechar && fechar < fluxo, 'Sangria/Fechar logo abaixo do saldo').toBe(true);
  });

  it('Histórico de caixas: sem subtítulo nem cartão no filtro', () => {
    const s = ler(CAIXA_HIST);
    expect(/<PageHeader\b[^>]*subtitle=/.test(s), 'Histórico sem subtítulo').toBe(false);
    expect(/caixaHistorico\.countMany/.test(s), 'Título com a contagem').toBe(true);
  });

  it('Playfair só em título de tela/seção, nunca em linha de item', () => {
    const com = [...REDESENHADAS, AGENDA_VIEWS, ADD_CLIENTE].filter((f) =>
      [...ler(f).matchAll(/font-display/g)].some((m) => {
        const antes = ler(f).slice(0, m.index);
        const tag = antes.slice(antes.lastIndexOf('<')).match(/^<(\w+)/)?.[1];
        return tag !== 'h1' && tag !== 'h2';
      }),
    );
    expect(com, `font-display fora de h1/h2: ${com.join(', ')}`).toEqual([]);
  });

  it('título do item em verde, não em tinta', () => {
    const com = [...REDESENHADAS, AGENDA_VIEWS].filter((f) =>
      /text-base font-semibold text-ink">\{(?:c\.nomeCompleto|a\.servicoNome|label|formaLabel)/.test(ler(f)),
    );
    expect(com, `Título de item em tinta: ${com.join(', ')}`).toEqual([]);
  });

  it('todo Cancelar que fecha sem salvar é dourado (variant="cancel")', () => {
    const fora: string[] = [];
    const varrer = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) varrer(p);
        else if (p.endsWith('.tsx')) {
          const s = readFileSync(p, 'utf-8');
          const re = /<Button\b((?:(?!<Button\b|<\/Button>)[\s\S])*?)>\s*\{(?:cancelLabel \?\? )?t\('(?:comum\.cancelar|superCupons\.cancel)'\)\}/g;
          for (const m of s.matchAll(re)) if (!/variant="cancel"/.test(m[1])) fora.push(path.relative(SRC, p));
        }
      }
    };
    varrer(SRC);
    expect(fora, `Cancelar fora do dourado: ${fora.join(', ')}`).toEqual([]);
  });

  it('novo agendamento do admin e da profissional usa o mesmo componente', () => {
    const paginas = [
      'pages/admin/agendamentos/AdminNovoAgendamentoPage.tsx',
      'pages/profissional/agenda/ProfissionalNovoAgendamentoPage.tsx',
    ];
    const sem = paginas.filter((f) => !/<NovoAgendamentoForm\b/.test(ler(f)) || /function (StepIndicator|SelectionCard)\b/.test(ler(f)));
    expect(sem, `Desenho próprio em vez do NovoAgendamentoForm: ${sem.join(', ')}`).toEqual([]);
  });

  it('listas divididas não usam .concentric', () => {
    const com = REDESENHADAS.filter((f) => /concentric[^"]*divide-y|divide-y[^"]*concentric/.test(ler(f)));
    expect(com, `.concentric arredonda cada linha: ${com.join(', ')}`).toEqual([]);
  });
});
