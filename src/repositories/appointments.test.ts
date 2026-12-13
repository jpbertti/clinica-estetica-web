// Fase 3, item 3.6: agendamentos (listas, criação, pagamento, avaliação e as
// ações do próprio cliente).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { arg, chamou, eq, sb } from '@/test/supabaseMock';
import type { AppointmentModel, EvaluationModel } from '@/types/models';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const upload = vi.hoisted(() => ({
  enviarImagemPublica: vi.fn(async (_b: string, _p: string, f: File) => `https://img/${f.name}`),
  pastaDoUsuario: vi.fn(async () => 'u1'),
}));
vi.mock('@/lib/uploadPublico', () => upload);

import { appointmentsRepo as repo, clientApptErrorKey } from './appointments';

beforeEach(() => sb.limpar());

const LINHA = {
  id: 'ag1',
  clinica_id: 'c1',
  cliente_id: 'cl1',
  profissional_id: 'p1',
  servico_id: 's1',
  data_hora: '2026-11-03T13:00:00Z',
  status: 'confirmado',
  valor_total: 150,
  reembolso_pendente: null,
  clinica: { nome_comercial: 'Bella' },
  servicos: { nome: 'Limpeza', duracao_minutos: 50, preco: 150 },
  cliente: { nome_completo: 'Carla' },
  profissional: { nome_completo: 'Ana', cargo: 'Esteticista' },
  pacote_contratado: { pacotes_templates: { titulo: 'Pacote 5' } },
  evaluation: [{ id: 'av1', agendamento_id: 'ag1', nota: 5, tags: null }],
};

describe('leitura', () => {
  it('converte a linha: nomes, serviço, pacote e avaliação (objeto ou lista)', async () => {
    sb.responder({ agendamentos: { data: [LINHA, { ...LINHA, id: 'ag2', evaluation: { id: 'av2', nota: 4 } }, { ...LINHA, id: 'ag3', evaluation: null }] } });
    const [a, b, c] = (await repo.listAll({ clinicaId: 'c1' })) as Array<AppointmentModel & { evaluation?: EvaluationModel }>;
    expect(a).toMatchObject({
      id: 'ag1',
      clinicaNome: 'Bella',
      clienteNome: 'Carla',
      profissionalNome: 'Ana',
      profissionalCargo: 'Esteticista',
      servicoNome: 'Limpeza',
      servicoDuracao: 50,
      pacoteNome: 'Pacote 5',
      reembolsoPendente: false,
    });
    expect(a.evaluation).toMatchObject({ id: 'av1', nota: 5, tags: [], fotos: [] });
    expect(b.evaluation?.id).toBe('av2');
    expect(c.evaluation).toBeUndefined();
  });

  it('lista da clínica com filtros', async () => {
    await repo.listAll({ clinicaId: 'c1', clienteId: 'cl1', profissionalId: 'p1', status: 'concluido', fromIso: 'A', toIso: 'B' });
    const q = sb.de('agendamentos')[0];
    expect([eq(q, 'clinica_id'), eq(q, 'cliente_id'), eq(q, 'profissional_id'), eq(q, 'status')]).toEqual(['c1', 'cl1', 'p1', 'concluido']);
    expect(chamou(q, 'gte', 'data_hora', 'A')).toBe(true);
    expect(chamou(q, 'lte', 'data_hora', 'B')).toBe(true);
  });

  it('próximos e histórico do usuário (como cliente ou profissional)', async () => {
    await repo.getUpcoming('u1');
    await repo.getPastForUser('u1');
    await repo.getUserAppointments('u1');
    const [prox, hist, todos] = sb.de('agendamentos');
    for (const q of [prox, hist, todos]) expect(chamou(q, 'or', 'cliente_id.eq.u1,profissional_id.eq.u1')).toBe(true);
    expect(chamou(prox, 'neq', 'status', 'cancelado')).toBe(true);
    expect(chamou(prox, 'neq', 'status', 'concluido')).toBe(true);
    expect(chamou(todos, 'neq', 'status', 'cancelado')).toBe(true);
  });

  it('sessões de um pacote em ordem; profissional por período e status', async () => {
    await repo.listByPackageContract('k1');
    expect(chamou(sb.de('agendamentos')[0], 'order', 'sessao_numero', { ascending: true })).toBe(true);
    await repo.listForProfessionalInRange('p1', 'A', 'B', 'todos');
    expect(eq(sb.de('agendamentos')[1], 'status')).toBeUndefined();
    await repo.listForProfessionalInRange('p1', 'A', 'B', 'confirmado');
    expect(eq(sb.de('agendamentos')[2], 'status')).toBe('confirmado');
  });

  it('um agendamento; inexistente dá null; erro sobe', async () => {
    sb.responder({ agendamentos: { data: LINHA } });
    expect((await repo.getById('ag1'))?.servicoNome).toBe('Limpeza');
    sb.responder({});
    expect(await repo.getById('x')).toBeNull();
    sb.responder({ agendamentos: { error: { message: 'x' } } });
    await expect(repo.getById('x')).rejects.toBeTruthy();
    await expect(repo.getUpcoming('u')).rejects.toBeTruthy();
  });
});

describe('escrita', () => {
  it('criar: começa pendente se não disser outro status', async () => {
    sb.responder({ agendamentos: { data: LINHA } });
    await repo.create({ clinicaId: 'c1', clienteId: 'cl1', profissionalId: 'p1', servicoId: 's1', dataHora: 'X' });
    expect(arg(sb.de('agendamentos')[0], 'insert')).toMatchObject({ clinica_id: 'c1', status: 'pendente', data_hora: 'X' });
  });

  it('status, cancelar, reagendar, desconto e troca de profissional', async () => {
    await repo.updateStatus('ag1', 'confirmado', 'obs');
    await repo.cancel('ag1');
    await repo.reschedule('ag1', 'Y');
    await repo.applyDiscount('ag1', 200, 20, 'aniversário');
    await repo.switchProfessional('ag1', 'p2');
    expect(sb.de('agendamentos').map((q) => arg(q, 'update'))).toEqual([
      { status: 'confirmado', observacoes: 'obs' },
      { status: 'cancelado' },
      { data_hora: 'Y', status: 'confirmado' },
      { valor_original: 200, desconto_valor: 20, desconto_motivo: 'aniversário' },
      { profissional_id: 'p2' },
    ]);
    expect(sb.de('agendamentos').every((q) => eq(q, 'id') === 'ag1')).toBe(true);
  });

  it('desfazer pagamento: tira caixa, forma, data e comissão', async () => {
    await repo.markAsUnpaid('ag1');
    expect(arg(sb.de('agendamentos')[0], 'update')).toEqual({
      pago: false,
      caixa_id: null,
      forma_pagamento: null,
      data_pagamento: null,
      parcelas: 1,
      convenio_nome: null,
      valor_comissao: 0,
    });
  });

  it('erro ao gravar sobe', async () => {
    sb.responder({ agendamentos: { error: { message: 'conflito de horário' } } });
    await expect(repo.cancel('ag1')).rejects.toMatchObject({ message: 'conflito de horário' });
  });
});

describe('cobrar e concluir (updateStatusOrPayment)', () => {
  const appt = { id: 'ag1', pago: false, valorTotal: 200, servicoPreco: 180 } as AppointmentModel;
  const enviado = () => arg(sb.de('agendamentos')[0], 'update');

  it('pagar: marca pago com data, comissão pelo % e caixa aberto', async () => {
    await repo.updateStatusOrPayment({
      appointmentId: 'ag1',
      newStatus: 'pagar',
      appointmentSnapshot: appt,
      paymentData: { forma_pagamento: 'pix', valor_total: 150 },
      activeCaixaId: 'cx1',
      comissaoPercentualProfissional: 40,
    });
    expect(enviado()).toMatchObject({ pago: true, forma_pagamento: 'pix', valor_comissao: 60, caixa_id: 'cx1' });
    expect(enviado().data_pagamento).toBeTruthy();
    expect(enviado().status).toBeUndefined();
  });

  it('já pago: não troca a data do pagamento', async () => {
    await repo.updateStatusOrPayment({ appointmentId: 'ag1', newStatus: 'pagar', appointmentSnapshot: { ...appt, pago: true } });
    expect(enviado().data_pagamento).toBeUndefined();
  });

  it('concluir sem pagamento lançado: marca pago; comissão só com dados de pagamento', async () => {
    await repo.updateStatusOrPayment({ appointmentId: 'ag1', newStatus: 'concluido', appointmentSnapshot: appt, comissaoPercentualProfissional: 50 });
    expect(enviado()).toMatchObject({ status: 'concluido', pago: true });
    expect(enviado().valor_comissao).toBeUndefined();
  });

  it('concluir com pagamento: comissão sobre o valor do atendimento', async () => {
    await repo.updateStatusOrPayment({
      appointmentId: 'ag1',
      newStatus: 'concluido',
      appointmentSnapshot: appt,
      paymentData: { forma_pagamento: 'dinheiro' },
      comissaoPercentualProfissional: 50,
    });
    expect(enviado().valor_comissao).toBe(100);
  });

  it('desconto registra quem deu e quando', async () => {
    await repo.updateStatusOrPayment({
      appointmentId: 'ag1',
      newStatus: 'pagar',
      appointmentSnapshot: appt,
      paymentData: { desconto_valor: 20 },
      descontoAplicadoPor: 'adm1',
    });
    expect(enviado()).toMatchObject({ desconto_aplicado_por: 'adm1' });
    expect(enviado().desconto_aplicado_em).toBeTruthy();
  });

  it('outros status (ex.: ausente): não mexe em pagamento nem caixa', async () => {
    await repo.updateStatusOrPayment({ appointmentId: 'ag1', newStatus: 'ausente', appointmentSnapshot: appt, activeCaixaId: 'cx1' });
    expect(enviado()).toEqual({ status: 'ausente' });
  });
});

describe('ações do cliente e avaliação', () => {
  it('cancelar como cliente: avisa se há reembolso pendente', async () => {
    sb.responder({ 'rpc:cliente_cancelar_agendamento': { data: { reembolso_pendente: true } } });
    expect(await repo.cancelarComoCliente('ag1')).toEqual({ reembolsoPendente: true });
    sb.responder({});
    expect(await repo.cancelarComoCliente('ag1')).toEqual({ reembolsoPendente: false });
  });

  it('reagendar como cliente vai pelo servidor; erro sobe', async () => {
    await repo.reagendarComoCliente('ag1', 'Z');
    expect(sb.de('rpc:cliente_reagendar_agendamento')[0].chamadas[0].a[0]).toEqual({ p_agendamento: 'ag1', p_nova_data: 'Z' });
    sb.responder({ 'rpc:cliente_reagendar_agendamento': { error: { message: 'prazo_expirado' } } });
    await expect(repo.reagendarComoCliente('ag1', 'Z')).rejects.toMatchObject({ message: 'prazo_expirado' });
  });

  it('erro do servidor vira chave de tradução', () => {
    expect(clientApptErrorKey({ message: 'prazo_expirado' })).toBe('erroAgendamento.prazo_expirado');
    expect(clientApptErrorKey({ message: 'horario_bloqueado: feriado' })).toBe('erroAgendamento.horario_bloqueado');
    expect(clientApptErrorKey({ message: 'outro erro' })).toBeNull();
    expect(clientApptErrorKey(null)).toBeNull();
  });

  it('avaliação nova pega a clínica do agendamento; existente só atualiza', async () => {
    sb.responder({ agendamentos: { data: { clinica_id: 'c1' } } });
    await repo.saveEvaluation({ agendamentoId: 'ag1', nota: 5 });
    expect(arg(sb.de('avaliacoes')[0], 'insert')).toMatchObject({ agendamento_id: 'ag1', nota: 5, clinica_id: 'c1' });
    await repo.saveEvaluation({ id: 'av1', agendamentoId: 'ag1', nota: 4 });
    expect(arg(sb.de('avaliacoes')[1], 'update')).toMatchObject({ nota: 4 });
    expect(eq(sb.de('avaliacoes')[1], 'id')).toBe('av1');
  });

  it('fotos da avaliação vão para a pasta da pessoa', async () => {
    const urls = await repo.uploadEvaluationPhotos([new File(['a'], 'a.jpg'), new File(['b'], 'b.jpg')]);
    expect(urls).toEqual(['https://img/a.jpg', 'https://img/b.jpg']);
    expect(upload.enviarImagemPublica).toHaveBeenCalledWith('avaliacoes', 'u1', expect.any(File), { prefixo: 'avaliacao', maxDim: 1600 });
  });
});

describe('limite de reserva da cliente (auditoria 12/12, V4)', () => {
  it('pergunta ao banco pela clínica e devolve o aviso ou null', async () => {
    sb.responder({ 'rpc:limite_reserva_cliente': { data: 'Você já tem 3 agendamentos aguardando' } });
    expect(await repo.limiteReserva('c1')).toBe('Você já tem 3 agendamentos aguardando');
    expect(chamou(sb.de('rpc:limite_reserva_cliente')[0], 'rpc', { p_clinica: 'c1' })).toBe(true);
    sb.responder({ 'rpc:limite_reserva_cliente': { data: null } });
    expect(await repo.limiteReserva('c1')).toBeNull();
  });
});
