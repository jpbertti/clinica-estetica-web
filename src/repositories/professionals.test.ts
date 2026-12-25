// Fase 3, item 3.6: equipe da clínica, agenda (horários ocupados, bloqueios)
// e vínculos com serviços e pacotes.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { arg, chamou, eq, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const enviarImagemPublica = vi.fn(async () => 'https://img/avatar.webp');
vi.mock('@/lib/uploadPublico', () => ({ enviarImagemPublica: (...a: unknown[]) => enviarImagemPublica(...(a as [])) }));

import { professionalsRepo as repo } from './professionals';

beforeEach(() => {
  sb.limpar();
  enviarImagemPublica.mockClear();
});

const perfil = (id: string, nome: string, extra: Record<string, unknown> = {}) => ({
  id,
  nome_completo: nome,
  email: `${id}@x`,
  tipo: 'profissional',
  ...extra,
});

describe('equipe da clínica', () => {
  it('lista em ordem alfabética, junta os dados internos da clínica e esconde inativos', async () => {
    sb.responder({
      profissional_clinicas: {
        data: [
          { ativo: true, profissional: perfil('p2', 'Bia') },
          { ativo: true, profissional: perfil('p1', 'Ana') },
          { ativo: true, profissional: perfil('p3', 'Carla', { ativo: false }) },
          { ativo: true, profissional: null },
        ],
      },
      'rpc:perfis_dados_internos': { data: [{ id: 'p1', comissao_agendamentos_percentual: 40 }] },
    });
    const lista = await repo.list('c1');
    expect(lista.map((p) => p.nomeCompleto)).toEqual(['Ana', 'Bia']);
    expect(lista[0].comissaoAgendamentosPercentual).toBe(40);
    expect(chamou(sb.de('profissional_clinicas')[0], 'in', 'papel', ['profissional'])).toBe(true);
    expect(eq(sb.de('profissional_clinicas')[0], 'ativo')).toBe(true);
    // Dados internos são os do vínculo com ESTA clínica (auditoria 12/12, V3).
    expect(arg(sb.de('rpc:perfis_dados_internos')[0], 'rpc')).toEqual({ p_ids: ['p2', 'p1', 'p3'], p_clinica: 'c1' });

    const todos = await repo.list('c1', false, true);
    expect(todos).toHaveLength(3);
    expect(chamou(sb.de('profissional_clinicas')[1], 'in', 'papel', ['profissional', 'admin', 'parceiro'])).toBe(true);
  });

  it('gestão da equipe: quem foi desativado na clínica aparece como inativo', async () => {
    sb.responder({
      profissional_clinicas: {
        data: [
          { ativo: false, profissional: perfil('p1', 'Ana') },
          { ativo: true, profissional: perfil('p2', 'Bia') },
        ],
      },
    });
    const todos = await repo.list('c1', false, true);
    expect(eq(sb.de('profissional_clinicas')[0], 'ativo')).toBeUndefined();
    expect(todos.map((p) => [p.nomeCompleto, p.ativo])).toEqual([['Ana', false], ['Bia', true]]);
  });

  it('sem permissão para os dados internos: lista mesmo assim', async () => {
    sb.responder({
      profissional_clinicas: { data: [{ profissional: perfil('p1', 'Ana') }] },
      'rpc:perfis_dados_internos': { error: { message: 'permission denied' } },
    });
    const [p] = await repo.list('c1');
    expect(p.comissaoAgendamentosPercentual).toBeUndefined();
  });

  it('vitrine pública: só nome, cargo e foto', async () => {
    sb.responder({ 'rpc:get_clinic_professionals': { data: [{ id: 'p1', nome: 'Ana', cargo: 'Esteticista', avatar_url: 'a.png', telefone: '9' }] } });
    expect(await repo.listClinicPublic('c1')).toEqual([
      { id: 'p1', nomeCompleto: 'Ana', email: '', tipo: 'profissional', cargo: 'Esteticista', avatarUrl: 'a.png' },
    ]);
  });

  it('quem atende um serviço ou pacote vem pela função pública', async () => {
    sb.responder({
      profissional_servicos: { data: [{ profissional_id: 'p1' }] },
      profissional_pacotes: { data: [] },
      'rpc:perfis_publicos': { data: [perfil('p1', 'Ana')] },
    });
    expect((await repo.listByService('s1')).map((p) => p.id)).toEqual(['p1']);
    expect(sb.de('rpc:perfis_publicos')[0].chamadas[0].a[0]).toEqual({ p_ids: ['p1'] });
    expect(await repo.listByPackage('k1')).toEqual([]);
  });

  it('um profissional pelo id; inexistente dá null', async () => {
    sb.responder({ perfis: { data: perfil('p1', 'Ana') }, 'rpc:perfis_dados_internos': { data: [{ id: 'p1', cpf: '1' }] } });
    expect((await repo.getById('p1'))?.nomeCompleto).toBe('Ana');
    sb.responder({});
    expect(await repo.getById('x')).toBeNull();
  });

  it('% de comissão: 0 quando não pode ver', async () => {
    sb.responder({ 'rpc:perfis_dados_internos': { data: [{ id: 'p1', comissao_agendamentos_percentual: '35' }] } });
    expect(await repo.getCommissionPct('p1', 'c1')).toBe(35);
    expect(arg(sb.de('rpc:perfis_dados_internos')[0], 'rpc')).toEqual({ p_ids: ['p1'], p_clinica: 'c1' });
    sb.responder({});
    expect(await repo.getCommissionPct('p1', 'c1')).toBe(0);
  });

  it('% de comissão: falha na leitura lança (não vira 0)', async () => {
    sb.responder({ 'rpc:perfis_dados_internos': { error: { message: 'sem rede' } } });
    await expect(repo.getCommissionPct('p1', 'c1')).rejects.toThrow('sem rede');
  });

  it('admins ativos da clínica e permissões', async () => {
    sb.responder({ profissional_clinicas: (c) => (eq(c, 'papel') ? { data: [{ profissional_id: 'a1' }] } : { data: { permissoes: { caixa: true } } }) });
    expect(await repo.getAdminIds('c1')).toEqual(['a1']);
    expect(await repo.getPermissoes('p1', 'c1')).toEqual({ caixa: true });
    await repo.setPermissoes('p1', 'c1', { caixa: false });
    expect(arg(sb.de('profissional_clinicas')[2], 'update')).toEqual({ permissoes: { caixa: false } });
  });

  it('editar: dados da pessoa no perfil; comissão, observação e ativo no vínculo da clínica', async () => {
    await repo.update('p1', {
      nomeCompleto: 'Ana Souza', comissaoAgendamentosPercentual: 50, comissaoProdutosPercentual: 5,
      observacoesInternas: 'nota', ativo: false,
    }, 'c1');
    expect(arg(sb.de('perfis')[0], 'update')).toEqual({ nome_completo: 'Ana Souza' });
    const vinculo = sb.de('profissional_clinicas')[0];
    expect(arg(vinculo, 'update')).toEqual({
      comissao_agendamentos_percentual: 50, comissao_produtos_percentual: 5, observacoes_internas: 'nota', ativo: false,
    });
    expect(eq(vinculo, 'profissional_id')).toBe('p1');
    expect(eq(vinculo, 'clinica_id')).toBe('c1');
  });

  it('editar só o ativo não toca no perfil global', async () => {
    await repo.update('p1', { ativo: true }, 'c1');
    expect(sb.de('perfis')).toHaveLength(0);
    expect(arg(sb.de('profissional_clinicas')[0], 'update')).toEqual({ ativo: true });
  });

  it('criar com acesso: papel de admin para tipo admin, e foto enviada antes', async () => {
    const foto = new File(['x'], 'a.png', { type: 'image/png' });
    await repo.createWithAuth({
      clinicaId: 'c1',
      nomeCompleto: 'Ana',
      email: 'a@x',
      cargo: 'Gerente',
      telefone: '11',
      tipo: 'admin',
      avatarFile: foto,
      comissaoAgendamentosPercentual: 0,
      comissaoProdutosPercentual: 0,
    });
    const p = sb.de('rpc:register_user_as_admin')[0].chamadas[0].a[0] as Record<string, unknown>;
    // Auditoria 12/12, V6: a senha não sai do navegador; o servidor manda o convite.
    expect(p).toMatchObject({ p_password: '', p_papel: 'admin', p_clinica: 'c1', p_avatar_url: 'https://img/avatar.webp', p_ativo: true, p_observacoes: '' });
  });

  it('criar: foto que falha não impede o cadastro; erro do servidor sobe', async () => {
    enviarImagemPublica.mockRejectedValueOnce(new Error('grande demais'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    sb.responder({ 'rpc:register_user_as_admin': { error: { message: 'email já existe' } } });
    await expect(
      repo.createWithAuth({
        clinicaId: 'c1', nomeCompleto: 'Ana', email: 'a@x', cargo: '', telefone: '', tipo: 'profissional',
        avatarFile: new File(['x'], 'a.png'), comissaoAgendamentosPercentual: 0, comissaoProdutosPercentual: 0,
      }),
    ).rejects.toMatchObject({ message: 'email já existe' });
    expect((sb.de('rpc:register_user_as_admin')[0].chamadas[0].a[0] as any).p_avatar_url).toBeUndefined();
  });
});

describe('vínculos com serviços e pacotes', () => {
  it('grava os novos, remove os desmarcados e não toca nos que ficaram', async () => {
    await repo.linkServices('p1', ['s0', 'outra-clinica'], ['s1', 's2', 'outra-clinica']);
    const [upsert, remover] = sb.de('profissional_servicos');
    expect(arg(upsert, 'upsert')).toEqual([
      { profissional_id: 'p1', servico_id: 's1' },
      { profissional_id: 'p1', servico_id: 's2' },
    ]);
    expect(chamou(remover, 'delete')).toBe(true);
    expect(chamou(remover, 'in', 'servico_id', ['s0'])).toBe(true);
  });

  it('nada marcado: remove os que estavam', async () => {
    await repo.linkPackages('p1', ['k1', 'k2'], []);
    const [remover] = sb.de('profissional_pacotes');
    expect(chamou(remover, 'delete')).toBe(true);
    expect(chamou(remover, 'in', 'pacote_id', ['k1', 'k2'])).toBe(true);
  });

  it('nada mudou: não grava nada', async () => {
    await repo.linkServices('p1', ['s1'], ['s1']);
    expect(sb.de('profissional_servicos')).toHaveLength(0);
  });

  it('falha ao gravar: não apaga nada', async () => {
    sb.responder({ profissional_pacotes: (c) => (chamou(c, 'upsert') ? { error: { message: 'x' } } : undefined) });
    await expect(repo.linkPackages('p1', ['k0'], ['k1'])).rejects.toBeTruthy();
    expect(sb.de('profissional_pacotes').some((c) => chamou(c, 'delete'))).toBe(false);
  });

  it('ids vinculados', async () => {
    sb.responder({ profissional_servicos: { data: [{ servico_id: 's1' }] }, profissional_pacotes: { data: [{ pacote_id: 'k1' }] } });
    expect(await repo.getLinkedServiceIds('p1')).toEqual(['s1']);
    expect(await repo.getLinkedPackageIds('p1')).toEqual(['k1']);
  });
});

describe('horários e agenda', () => {
  it('horários da clínica por dia e dias abertos', async () => {
    sb.responder({ horarios_clinica: { data: [{ dia_semana: 1, fechado: false }, { dia_semana: 0, fechado: true }, { dia_semana: 2 }] } });
    expect(Object.keys(await repo.getClinicHours('c1'))).toEqual(['0', '1', '2']);
    expect([...(await repo.getClinicAvailabilityDays('c1'))].sort()).toEqual([1, 2]);
  });

  it('expediente e almoço do profissional', async () => {
    sb.responder({ horarios_trabalho_profissional: { data: [{ dia_semana: 1 }] }, horarios_almoco_profissional: { data: [] } });
    expect(await repo.getWorkingHours('p1', 'c1')).toEqual([{ dia_semana: 1 }]);
    expect(await repo.getLunchHours('p1', 'c1')).toEqual([]);
  });

  it('livre: só se não encostar em outro atendimento do dia', async () => {
    const as10 = new Date(2026, 10, 3, 10).toISOString();
    sb.responder({ agendamentos: { data: [{ data_hora: as10, servicos: { duracao_minutos: 50 } }] } });
    expect(await repo.checkProfessionalAvailability('p1', new Date(2026, 10, 3, 10, 30), 30)).toBe(false);
    expect(await repo.checkProfessionalAvailability('p1', new Date(2026, 10, 3, 9, 30), 30)).toBe(true);
    expect(await repo.checkProfessionalAvailability('p1', new Date(2026, 10, 3, 10, 50), 30)).toBe(true);
    // Sem duração no serviço, conta 60 minutos.
    sb.responder({ agendamentos: { data: [{ data_hora: as10, servicos: null }] } });
    expect(await repo.checkProfessionalAvailability('p1', new Date(2026, 10, 3, 10, 50), 30)).toBe(false);
  });

  it('horários ocupados: todas as clínicas do profissional e os da própria cliente', async () => {
    const as10 = new Date(2026, 10, 3, 10).toISOString();
    const as15 = new Date(2026, 10, 3, 15).toISOString();
    sb.responder({
      'rpc:get_professional_occupied_slots': { data: [{ data_hora: as10, duracao_minutos: 50 }, { data_hora: as15 }] },
      agendamentos: { data: [{ data_hora: as10 }, { data_hora: new Date(2026, 10, 3, 17).toISOString(), servicos: { duracao_minutos: 30 } }] },
    });
    const r = await repo.getOccupiedTimes({ profId: 'p1', date: new Date(2026, 10, 3), clientId: 'cl', excludeId: 'ag9' });
    expect(r.map((o) => [o.dateTime.getHours(), o.duration])).toEqual([
      [10, 50],
      [15, 60],
      [17, 30],
    ]);
    const c = sb.de('agendamentos')[0];
    expect(eq(c, 'cliente_id')).toBe('cl');
    expect(chamou(c, 'neq', 'id', 'ag9')).toBe(true);
  });

  it('horários ocupados sem cliente: só a função do servidor; erro sobe', async () => {
    sb.responder({ 'rpc:get_professional_occupied_slots': { error: { message: 'x' } } });
    await expect(repo.getOccupiedTimes({ profId: 'p1', date: new Date() })).rejects.toBeTruthy();
    expect(sb.de('agendamentos')).toHaveLength(0);
  });

  it('qualquer horário ocupado no dia', async () => {
    sb.responder({ agendamentos: { data: [{ data_hora: new Date(2026, 10, 3, 9).toISOString() }] } });
    const r = await repo.getAnyOccupiedTimes(new Date(2026, 10, 3), 'ag1');
    expect(r[0].duration).toBe(60);
    expect(chamou(sb.de('agendamentos')[0], 'neq', 'id', 'ag1')).toBe(true);
  });

  it('bloqueios do mês: do profissional ou da clínica toda', async () => {
    await repo.getMonthlyBlocks('c1', 'p1', 2026, 2);
    const c = sb.de('rpc:bloqueios_agenda_periodo')[0];
    expect(chamou(c, 'rpc', { p_clinica: 'c1', p_desde: '2026-02-01', p_ate: '2026-02-28' })).toBe(true);
    expect(chamou(c, 'or', 'profissional_id.eq.p1,profissional_id.is.null')).toBe(true);
    await repo.getMonthlyBlocks('c1', null, 2026, 2);
    expect(chamou(sb.de('rpc:bloqueios_agenda_periodo')[1], 'or')).toBe(false);
  });

  it('bloqueios e almoço do dia; sem resposta do banco não dá para dizer que está livre', async () => {
    sb.responder({
      'rpc:bloqueios_agenda_periodo': { data: [{ id: 'b1' }] },
      horarios_trabalho_profissional: { data: { hora_inicio: '09:00' } },
      horarios_almoco_profissional: { error: { message: 'timeout' } },
    });
    await expect(repo.getProfessionalBlocksAndLunch('c1', 'p1', new Date(2026, 10, 3))).rejects.toMatchObject({ message: 'timeout' });
    sb.responder({ 'rpc:bloqueios_agenda_periodo': { data: [{ id: 'b1' }] }, horarios_trabalho_profissional: { data: { hora_inicio: '09:00' } } });
    expect(await repo.getProfessionalBlocksAndLunch('c1', 'p1', new Date(2026, 10, 3))).toEqual({
      blocks: [{ id: 'b1' }],
      work: { hora_inicio: '09:00' },
      lunch: null,
    });
  });

  it('vários profissionais de uma vez: bloqueio geral vale para todos', async () => {
    expect(await repo.getBlocksAndLunchForProfessionals('c1', [], new Date())).toEqual({});
    sb.responder({
      'rpc:bloqueios_agenda_periodo': { data: [{ id: 'b1', profissional_id: 'p1' }, { id: 'geral', profissional_id: null }] },
      horarios_trabalho_profissional: { data: [{ profissional_id: 'p2', hora_inicio: '08:00' }] },
      horarios_almoco_profissional: { data: [{ profissional_id: 'p1' }] },
    });
    const r = await repo.getBlocksAndLunchForProfessionals('c1', ['p1', 'p2'], new Date(2026, 10, 3));
    expect(r.p1.blocks.map((b) => b.id)).toEqual(['b1', 'geral']);
    expect(r.p2.blocks.map((b) => b.id)).toEqual(['geral']);
    expect(r.p1.work).toBeNull();
    expect(r.p2.work).toEqual({ profissional_id: 'p2', hora_inicio: '08:00' });
    expect(r.p1.lunch).toEqual({ profissional_id: 'p1' });
    expect(sb.consultas).toHaveLength(3);
  });

  it('dia bloqueado inteiro; erro conta como não bloqueado', async () => {
    sb.responder({ bloqueios_agenda: { data: [{ id: 'b' }] } });
    expect(await repo.isDateBlocked('p1', new Date(2026, 10, 3))).toBe(true);
    expect(eq(sb.de('bloqueios_agenda')[0], 'data')).toBe('2026-11-03');
    sb.responder({ bloqueios_agenda: { error: { message: 'x' } } });
    expect(await repo.isDateBlocked('p1', new Date())).toBe(false);
  });

  it('salvar a semana: uma requisição; semana vazia não chama nada', async () => {
    await repo.upsertWorkingHours('p1', 'c1', []);
    await repo.upsertLunchHours('p1', 'c1', []);
    expect(sb.consultas).toHaveLength(0);
    await repo.upsertWorkingHours('p1', 'c1', [{ diaSemana: 1, horaInicio: '09:00', horaFim: '18:00', fechado: false }]);
    await repo.upsertLunchHours('p1', 'c1', [{ diaSemana: 1, horaInicio: '12:00', horaFim: '13:00', ativo: true }]);
    expect(arg(sb.de('horarios_trabalho_profissional')[0], 'upsert')).toEqual([
      { profissional_id: 'p1', clinica_id: 'c1', dia_semana: 1, hora_inicio: '09:00', hora_fim: '18:00', fechado: false },
    ]);
    expect(arg(sb.de('horarios_almoco_profissional')[0], 'upsert', 1)).toEqual({ onConflict: 'profissional_id,clinica_id,dia_semana' });
  });

  it('bloqueios: criar, remover e listar a partir de uma data', async () => {
    await repo.addAgendaBlock({ clinicaId: 'c1', profissionalId: 'p1', data: '2026-11-03' });
    expect(arg(sb.de('bloqueios_agenda')[0], 'insert')).toMatchObject({ dia_todo: false, data: '2026-11-03' });
    await repo.removeAgendaBlock('b1');
    expect(eq(sb.de('bloqueios_agenda')[1], 'id')).toBe('b1');
    await repo.listAgendaBlocks('c1', 'p1', '2026-11-01');
    const lista = sb.de('rpc:bloqueios_agenda_periodo')[0];
    expect(chamou(lista, 'rpc', { p_clinica: 'c1', p_desde: '2026-11-01' })).toBe(true);
    expect(eq(lista, 'profissional_id')).toBe('p1');
  });

  it('utilitários de data', () => {
    expect(repo.isoDate(new Date(2026, 0, 5))).toBe('2026-01-05');
    const d = repo.parseTimeToDate('14:30', new Date(2026, 10, 3, 8));
    expect([d.getDate(), d.getHours(), d.getMinutes()]).toEqual([3, 14, 30]);
  });
});
