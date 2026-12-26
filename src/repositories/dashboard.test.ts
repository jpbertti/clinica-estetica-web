// Fase 3, item 3.6: números do painel da clínica e o texto das atividades.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { arg, chamou, eq, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { activityDisplayDescription, dashboardRepo, type DashboardAtividade } from './dashboard';

const INI = new Date(2026, 10, 1);
const FIM = new Date(2026, 10, 30, 23, 59);

beforeEach(() => sb.limpar());

describe('painel: getStats', () => {
  it('faturamento = tudo o que entrou, com estornos à parte; status, clientes, avaliações e lembretes', async () => {
    sb.responder({
      'rpc:painel_resumo': {
        data: {
          procedimentos: '150.50', produtos: 30, pacotes: 900, outras: '20', estornos: 15, atendimentos: 7, clientes: 2, notas: [0, 1, 0, 1, 2],
          concluidos: 2, confirmados: 1, cancelados: 1, faltas: 2, lembretes_enviados: 2, lembretes_nao_enviados: 2,
        },
      },
    });
    expect(await dashboardRepo.getStats('c1', INI, FIM)).toEqual({
      faturamento: 1100.5,
      faturamentoProcedimentos: 150.5,
      faturamentoProdutos: 30,
      faturamentoPacotes: 900,
      faturamentoOutras: 20,
      estornos: 15,
      totalAtendimentos: 7,
      totalClientes: 2,
      totalProcedimentos: 2,
      totalAvaliacoes: 4,
      satisfacao: { total: 4, media: 4, notas: [0, 1, 0, 1, 2], indice: 25 },
      confirmados: 1,
      cancelados: 1,
      noShow: 2,
      lembretesEnviados: 2,
      lembretesNaoEnviados: 2,
    });
    // Uma consulta só, somada no banco (supabase/tests/relatorios_no_banco.sql).
    expect(sb.consultas).toHaveLength(1);
    expect(arg(sb.consultas[0], 'rpc')).toEqual({ p_clinica: 'c1', p_inicio: INI.toISOString(), p_fim: FIM.toISOString() });
  });

  it('clínica sem movimento: tudo zero', async () => {
    const s = await dashboardRepo.getStats('c1', INI, FIM);
    expect(s.faturamento).toBe(0);
    expect(s.totalClientes).toBe(0);
    expect(s.totalAvaliacoes).toBe(0);
    expect(s.satisfacao.indice).toBeNull();
  });
});

describe('painel: listas do detalhe', () => {
  // T-34: a lista mostra os mesmos lançamentos que somam no cartão.
  it('entradas: o que foi pago no período, com o tipo de cada lançamento', async () => {
    sb.responder({
      contas: {
        data: [
          { id: 1, tipo_conta: 'receber', categoria: 'procedimento' },
          { id: 2, tipo_conta: 'receber', categoria: 'pacote' },
          { id: 3, tipo_conta: 'receber', categoria: 'venda_produto' },
          { id: 4, tipo_conta: 'receber', categoria: null },
          { id: 5, tipo_conta: 'pagar', categoria: 'estorno' },
        ],
      },
    });
    const r = await dashboardRepo.listEntradas('c1', INI, FIM);
    expect(r.map((e) => e.tipo)).toEqual(['servicos', 'pacotes', 'produtos', 'outras', 'estornos']);
    const c = sb.de('contas')[0];
    expect(eq(c, 'status_pagamento')).toBe('pago');
    expect(chamou(c, 'or', 'tipo_conta.eq.receber,categoria.eq.estorno')).toBe(true);
    expect(chamou(c, 'gte', 'data_pagamento')).toBe(true);
  });

  it('agendamentos por status filtram pela data do horário', async () => {
    await dashboardRepo.listAgendamentos('c1', INI, FIM, { statuses: ['cancelado'] });
    const c = sb.de('agendamentos')[0];
    expect(chamou(c, 'in', 'status', ['cancelado'])).toBe(true);
    expect(chamou(c, 'gte', 'data_hora')).toBe(true);
  });

  // Auditoria 12/2026, P-01: a API devolve até 1.000 linhas por resposta.
  it('lista com mais de 1.000 linhas vem inteira, em blocos', async () => {
    const todas = Array.from({ length: 1500 }, (_, i) => ({ id: i }));
    sb.responder((c) => {
      const faixa = c.chamadas.filter((x) => x.m === 'range').at(-1)?.a as [number, number];
      return { data: todas.slice(faixa[0], faixa[1] + 1) };
    });
    expect(await dashboardRepo.listAgendamentos('c1', INI, FIM)).toEqual(todas);
    expect(await dashboardRepo.listEntradas('c1', INI, FIM)).toHaveLength(1500);
  });

  it('erro na lista sobe', async () => {
    sb.responder({ agendamentos: { error: { message: 'x' } } });
    await expect(dashboardRepo.listAgendamentos('c1', INI, FIM)).rejects.toBeTruthy();
  });

  it('base de clientes sem repetir', async () => {
    sb.responder({
      agendamentos: {
        data: [
          { cliente_id: 'a', cliente: { nome_completo: 'Ana' } },
          { cliente_id: 'a', cliente: { nome_completo: 'Ana' } },
          { cliente_id: 'b', cliente: null },
          { cliente_id: null },
        ],
      },
    });
    expect(await dashboardRepo.listClientesBase('c1')).toEqual([{ id: 'a', nome_completo: 'Ana' }, { id: 'b' }]);
  });

  it('lembretes: todos, só enviados ou só os que falharam', async () => {
    sb.responder({ lembretes_log: { data: [{ status: 'enviado' }, { status: 'simulado' }, { status: 'falha' }] } });
    expect(await dashboardRepo.listLembretes('c1', INI, FIM)).toHaveLength(3);
    expect(await dashboardRepo.listLembretes('c1', INI, FIM, true)).toHaveLength(2);
    expect(await dashboardRepo.listLembretes('c1', INI, FIM, false)).toEqual([{ status: 'falha' }]);
  });

  it('avaliações e últimos agendamentos', async () => {
    sb.responder({ avaliacoes: { data: [{ id: 1 }] }, agendamentos: { data: [{ id: 3 }] } });
    expect(await dashboardRepo.listAvaliacoes('c1', INI, FIM)).toEqual([{ id: 1 }]);
    expect(await dashboardRepo.getRecentAppointments('c1', 3)).toEqual([{ id: 3 }]);
    expect(chamou(sb.de('agendamentos')[0], 'limit', 3)).toBe(true);
  });
});

describe('atividades', () => {
  const linha = { id: 'a1', tipo: 'cliente', titulo: 'T', descricao: 'D', criado_em: '2026-11-03', metadata: '{"x":1}', actor: { nome_completo: 'Ana' } };

  it('converte a linha do banco (metadata em texto ou objeto)', async () => {
    sb.responder({ dashboard_atividades: { data: [linha, { ...linha, id: 'a2', metadata: 'quebrado', is_lida: true, actor: null }] } });
    const r = await dashboardRepo.getRecentActivities('c1');
    expect(r[0]).toEqual({ id: 'a1', tipo: 'cliente', titulo: 'T', descricao: 'D', criadoEm: '2026-11-03', isLida: false, metadata: { x: 1 }, actorName: 'Ana' });
    expect(r[1]).toMatchObject({ metadata: null, isLida: true, actorName: null });
  });

  it('filtros da lista completa', async () => {
    await dashboardRepo.getAllActivities('c1', { start: INI, userId: 'u1', tipo: 'agendamento', newestFirst: false, limite: 20 });
    const c = sb.de('dashboard_atividades')[0];
    expect(eq(c, 'user_id')).toBe('u1');
    expect(eq(c, 'tipo')).toBe('agendamento');
    expect(chamou(c, 'order', 'criado_em', { ascending: true })).toBe(true);
    expect(chamou(c, 'limit', 20)).toBe(true);
  });

  it('uma atividade pelo id; inexistente dá null', async () => {
    sb.responder({ dashboard_atividades: { data: linha } });
    expect((await dashboardRepo.getActivityById('a1'))?.id).toBe('a1');
    sb.responder({});
    expect(await dashboardRepo.getActivityById('x')).toBeNull();
  });

  it('marcar lidas: uma ou todas da clínica', async () => {
    await dashboardRepo.markActivityRead('a1');
    await dashboardRepo.markAllActivitiesRead('c1');
    const [uma, todas] = sb.de('dashboard_atividades');
    expect(arg(uma, 'update')).toEqual({ is_lida: true });
    expect(eq(uma, 'id')).toBe('a1');
    expect(eq(todas, 'clinica_id')).toBe('c1');
    expect(eq(todas, 'is_lida')).toBe(false);
  });

  it('contagem de não lidas; erro conta zero', async () => {
    sb.responder({ dashboard_atividades: { count: 7 } });
    expect(await dashboardRepo.countUnreadActivities('c1')).toBe(7);
    sb.responder({ dashboard_atividades: { error: { message: 'x' } } });
    expect(await dashboardRepo.countUnreadActivities('c1')).toBe(0);
  });

  it('registrar atividade vai pelo servidor (o autor é quem chamou)', async () => {
    await dashboardRepo.logActivity({ clinicaId: 'c1', tipo: 't', titulo: 'T', descricao: 'D', userId: 'outro' });
    const args = sb.de('rpc:registrar_atividade')[0].chamadas[0].a[0];
    expect(args).toEqual({ p_clinica: 'c1', p_tipo: 't', p_titulo: 'T', p_descricao: 'D', p_metadata: {} });
  });

  it('membros ativos da clínica; erro dá lista vazia', async () => {
    sb.responder({ profissional_clinicas: { data: [{ profissional: { id: 'p1' } }, { profissional: null }] } });
    expect(await dashboardRepo.getClinicMembers('c1')).toEqual([{ id: 'p1' }]);
    sb.responder({ profissional_clinicas: { error: { message: 'x' } } });
    expect(await dashboardRepo.getClinicMembers('c1')).toEqual([]);
  });
});

describe('texto da atividade', () => {
  const base: DashboardAtividade = { id: 'a', tipo: 'agendamento', titulo: '', descricao: 'original', criadoEm: '', isLida: false };
  const meta = {
    data_hora: new Date(2026, 10, 3, 14, 30).toISOString(),
    duracao_minutos: 50,
    cliente: 'Carla',
    profissional: 'Ana',
    procedimento: 'Limpeza',
  };

  it('novo agendamento: horário local com início e fim', () => {
    expect(activityDisplayDescription({ ...base, metadata: meta })).toBe(
      'Novo agendamento: Limpeza com Ana às 14:30 - 15:20 no dia 03/11.',
    );
  });

  it('confirmação: diz quem confirmou', () => {
    expect(activityDisplayDescription({ ...base, tipo: 'confirmacao', metadata: meta })).toBe(
      'Carla confirmou Limpeza com Ana para 14:30 - 15:20 no dia 03/11.',
    );
  });

  it('sem dados suficientes ou outro tipo: mantém a descrição', () => {
    expect(activityDisplayDescription({ ...base, metadata: null })).toBe('original');
    expect(activityDisplayDescription({ ...base, metadata: { data_hora: meta.data_hora } })).toBe('original');
    expect(activityDisplayDescription({ ...base, tipo: 'cliente', metadata: meta })).toBe('original');
    expect(activityDisplayDescription({ ...base, tipo: 'reagendamento', metadata: meta })).toBe('original');
  });

  it('valor gravado pelo banco sai em reais', () => {
    const r = activityDisplayDescription({ ...base, tipo: 'pagamento', descricao: 'Pago R$ 89.00 via Pix' });
    expect(r.replace(/\s/g, ' ')).toBe('Pago R$ 89,00 via Pix');
  });

  it('atividade sem descrição (coluna nula) não derruba o painel', () => {
    const semDescricao = { ...base, tipo: 'cliente', descricao: null as unknown as string };
    expect(activityDisplayDescription(semDescricao)).toBe('');
  });
});
