/**
 * Guarda das telas do admin e da profissional no celular (ver DESIGN.md › Admin e profissional no celular).
 * Cada tela redesenhada na etapa 4 entra aqui.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const ler = (rel: string) => readFileSync(path.join(SRC, rel), 'utf-8');

const PAINEL = 'pages/admin/dashboard/AdminDashboardPage.tsx';
const AGENDA = 'pages/admin/agendamentos/AdminAgendamentosPage.tsx';
const AGENDA_VIEWS = 'components/agenda/AgendaViews.tsx';
const CLIENTES = 'pages/admin/clientes/AdminClientesPage.tsx';
const FICHA = 'pages/admin/clientes/AdminDetalhesClientePage.tsx';
const CAIXA = 'pages/admin/financeiro/AdminCaixaPage.tsx';
const CAIXA_HIST = 'pages/admin/financeiro/AdminCaixaHistoryPage.tsx';
const REDESENHADAS = [PAINEL, AGENDA, CLIENTES, FICHA, CAIXA, CAIXA_HIST];

describe('admin e profissional no celular', () => {
  it('cartões usam bg-bg-card, nunca bg-white', () => {
    const com = REDESENHADAS.filter((f) => /\bbg-white(?![\w/-])/.test(ler(f)));
    expect(com, `bg-white some no modo escuro: ${com.join(', ')}`).toEqual([]);
  });

  it('seções com sobretítulo + Playfair', () => {
    const sem = REDESENHADAS.filter((f) => {
      const s = ler(f);
      return !/className="eyebrow"/.test(s) || !/<h2 className="[^"]*font-display/.test(s);
    });
    expect(sem, `Seção sem .eyebrow + título Playfair: ${sem.join(', ')}`).toEqual([]);
  });

  it('Painel: título "Painel", pendentes em linha e grades de 3 colunas', () => {
    const s = ler(PAINEL);
    expect(/<PageHeader\b[^>]*title=\{t\('nav\.painel'\)\}/.test(s), 'Painel usa PageHeader com nav.painel').toBe(true);
    expect(/<PendingAppointmentsCard\b[^>]*variant="row"/.test(s), 'Pendentes como aviso em linha').toBe(true);
    expect((s.match(/grid grid-cols-3/g) ?? []).length, 'Indicadores e ações em 3 colunas').toBeGreaterThanOrEqual(2);
  });

  it('Agenda: título "Agenda", abas, sem calendário expandido, lista no celular', () => {
    const s = ler(AGENDA);
    expect(/<PageHeader\s+title=\{tr\('nav\.agenda'\)\}/.test(s), 'Agenda usa PageHeader com nav.agenda').toBe(true);
    expect(/<Tabs<ViewMode>/.test(s), 'Vistas como abas Tabs').toBe(true);
    expect(/grid-cols-7/.test(s), 'Calendário "Abrir calendário" não volta').toBe(false);
    expect(/matchMedia\?\.\('\(min-width: 768px\)'\)\.matches \? 'grid' : 'list'/.test(s), 'Celular abre na Lista').toBe(true);
    expect(/className="num [^"]*">\{fmt\(date\)\}/.test(ler(AGENDA_VIEWS)), 'Horários em .num').toBe(true);
    expect(/clienteAvatar/.test(ler(AGENDA_VIEWS)), 'Atendimento sem foto da cliente').toBe(false);
  });

  it('Clientes: sem subtítulo, sem recarregar, lista em cartão único', () => {
    const s = ler(CLIENTES);
    expect(/<PageHeader\b[^>]*subtitle=/.test(s), 'Clientes sem subtítulo').toBe(false);
    expect(/RotateCcw/.test(s), 'Sem botão de recarregar').toBe(false);
    expect(/fade-x/.test(s), 'Filtros rolam com fade-x').toBe(true);
    expect(/cli\.countMany/.test(s), 'Título da lista com a contagem').toBe(true);
  });

  it('Ficha da cliente: nome só no título, telefone formatado, histórico', () => {
    const s = ler(FICHA);
    expect(/<h2[^>]*>\{client\.nomeCompleto\}/.test(s), 'Nome não se repete abaixo do título').toBe(false);
    expect(/phoneMask\(client\.telefone\)/.test(s), 'Telefone formatado').toBe(true);
    expect(/clidet\.history/.test(s), 'Agendamentos como Histórico').toBe(true);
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
    expect(/caixahist\.countMany/.test(s), 'Título com a contagem').toBe(true);
  });

  it('listas divididas não usam .concentric', () => {
    const com = REDESENHADAS.filter((f) => /concentric[^"]*divide-y|divide-y[^"]*concentric/.test(ler(f)));
    expect(com, `.concentric arredonda cada linha: ${com.join(', ')}`).toEqual([]);
  });
});
