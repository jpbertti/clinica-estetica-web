import { supabase } from '@/lib/supabase';
import type { Database, Tables, TablesUpdate } from '@/types/database';
import type { ProfessionalModel, UserType } from '@/types/models';
import { enviarImagemPublica } from '@/lib/uploadPublico';

type DadosInternos = Database['public']['Functions']['perfis_dados_internos']['Returns'][number];
/** Perfil como chega das consultas: colunas públicas, às vezes com os dados internos. */
type PerfilLinha = Pick<Tables<'perfis'>, 'id' | 'nome_completo' | 'tipo'> &
  Partial<Omit<Tables<'perfis'>, 'id' | 'nome_completo' | 'tipo'>> &
  Partial<DadosInternos>;

/** Horários de um dia da semana, como estão no banco. */
export type HorarioClinicaRow = Tables<'horarios_clinica'>;
export type HorarioTrabalhoRow = Tables<'horarios_trabalho_profissional'>;
export type HorarioAlmocoRow = Tables<'horarios_almoco_profissional'>;
export type BloqueioAgendaRow = Tables<'bloqueios_agenda'>;

const mapProfessional = (row: PerfilLinha): ProfessionalModel => ({
  id: row.id,
  nomeCompleto: row.nome_completo,
  email: row.email ?? '',
  telefone: row.telefone,
  tipo: row.tipo as UserType,
  cargo: row.cargo,
  avatarUrl: row.avatar_url,
  criadoEm: row.criado_em,
  comissaoProdutosPercentual: row.comissao_produtos_percentual,
  comissaoAgendamentosPercentual: row.comissao_agendamentos_percentual,
  observacoesInternas: row.observacoes_internas,
  ativo: row.ativo ?? true,
});

const isoDate = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const parseTimeToDate = (time: string, base: Date) => {
  const [h, m] = time.split(':').map((x) => parseInt(x, 10));
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m, 0, 0);
};

export interface OccupiedTime {
  dateTime: Date;
  duration: number;
  type?: 'appointment' | 'block' | 'lunch';
}

/** Colunas de `perfis` liberadas para leitura direta (o resto via RPC). */
export const PERFIL_COLS = 'id, nome_completo, email, telefone, tipo, cargo, avatar_url, ativo, criado_em';

/** CPF, comissões e observações internas — só o próprio, super admin ou quem
 *  tem permissão "caixa" numa clínica do profissional (RPC no servidor). */
async function dadosInternos(ids: string[]): Promise<Map<string, DadosInternos>> {
  const map = new Map<string, DadosInternos>();
  if (ids.length === 0) return map;
  const { data, error } = await supabase.rpc('perfis_dados_internos', { p_ids: ids });
  if (error) return map;
  for (const r of data ?? []) map.set(r.id, r);
  return map;
}

const comInternos = async <T extends { id: string }>(rows: T[]): Promise<(T & Partial<DadosInternos>)[]> => {
  const internos = await dadosInternos(rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, ...(internos.get(r.id) ?? {}) }));
};

/** Equipe ativa (nome, foto, cargo) para a vitrine — sem contato nem dados internos. */
async function perfisPublicos(ids: string[]): Promise<ProfessionalModel[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.rpc('perfis_publicos', { p_ids: ids });
  if (error) throw error;
  return (data ?? []).map(mapProfessional);
}

export const professionalsRepo = {
  /**
   * Lista profissionais/admins de UMA clínica via `profissional_clinicas`.
   * Quando `excludeAdmins=true` (padrão), retorna apenas papel='profissional'.
   * Quando false, inclui também 'admin' e 'parceiro'.
   * Por padrão exclui contas removidas (perfil `ativo=false`) — passe
   * `includeInactive=true` para a tela de gestão de profissionais.
   */
  async list(
    clinicaId: string,
    excludeAdmins = true,
    includeInactive = false,
  ): Promise<ProfessionalModel[]> {
    const papeis = excludeAdmins ? ['profissional'] : ['profissional', 'admin', 'parceiro'];
    const { data, error } = await supabase
      .from('profissional_clinicas')
      .select(
`papel, profissional:perfis!profissional_id(${PERFIL_COLS})`)
      .eq('clinica_id', clinicaId)
      .eq('ativo', true)
      .in('papel', papeis);
    if (error) throw error;
    const rows = await comInternos((data ?? []).flatMap((r) => (r.profissional ? [r.profissional] : [])));
    const list = rows
      .map(mapProfessional)
      .filter((p) => includeInactive || p.ativo !== false)
      .sort((a, b) => a.nomeCompleto.localeCompare(b.nomeCompleto));
    return list;
  },

  /**
   * Lista profissionais ativos de uma clínica para a VITRINE pública.
   * Usa RPC SECURITY DEFINER porque `profissional_clinicas` não é público (RLS).
   * Retorna só o necessário para exibição: id, nome, avatar e cargo (especialidade).
   */
  async listClinicPublic(clinicaId: string): Promise<ProfessionalModel[]> {
    const { data, error } = await supabase.rpc('get_clinic_professionals', {
      p_clinica: clinicaId,
    });
    if (error) throw error;
    return (data ?? []).map((row) => ({
      id: row.id,
      nomeCompleto: row.nome,
      email: '',
      tipo: 'profissional',
      cargo: row.cargo,
      avatarUrl: row.avatar_url,
    })) as ProfessionalModel[];
  },

  /** Lista profissionais que atendem um serviço — INTERSECÇÃO com a clínica do serviço. */
  async listByService(servicoId: string): Promise<ProfessionalModel[]> {
    const { data: links, error: e1 } = await supabase
      .from('profissional_servicos')
      .select('profissional_id')
      .eq('servico_id', servicoId);
    if (e1) throw e1;
    if (!links || links.length === 0) return [];
    return perfisPublicos(links.map((r) => r.profissional_id));
  },

  async listByPackage(packageId: string): Promise<ProfessionalModel[]> {
    const { data: links, error: e1 } = await supabase
      .from('profissional_pacotes')
      .select('profissional_id')
      .eq('pacote_id', packageId);
    if (e1) throw e1;
    if (!links || links.length === 0) return [];
    return perfisPublicos(links.map((r) => r.profissional_id));
  },

  async getById(id: string): Promise<ProfessionalModel | null> {
    const { data, error } = await supabase.from('perfis').select(PERFIL_COLS).eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const [row] = await comInternos([data]);
    return mapProfessional(row);
  },

  /** % de comissão por atendimento do profissional (0 se não puder ver). */
  async getCommissionPct(id: string): Promise<number> {
    const internos = await dadosInternos([id]);
    return Number(internos.get(id)?.comissao_agendamentos_percentual ?? 0);
  },

  async getWorkingHours(profId: string, clinicaId: string): Promise<HorarioTrabalhoRow[]> {
    const { data, error } = await supabase
      .from('horarios_trabalho_profissional')
      .select('*')
      .eq('profissional_id', profId)
      .eq('clinica_id', clinicaId)
      .order('dia_semana');
    if (error) throw error;
    return data ?? [];
  },

  async getLunchHours(profId: string, clinicaId: string): Promise<HorarioAlmocoRow[]> {
    const { data, error } = await supabase
      .from('horarios_almoco_profissional')
      .select('*')
      .eq('profissional_id', profId)
      .eq('clinica_id', clinicaId)
      .order('dia_semana');
    if (error) throw error;
    return data ?? [];
  },

  async getClinicHours(clinicaId: string): Promise<Record<number, HorarioClinicaRow>> {
    const { data, error } = await supabase
      .from('horarios_clinica')
      .select('*')
      .eq('clinica_id', clinicaId);
    if (error) throw error;
    const map: Record<number, HorarioClinicaRow> = {};
    (data ?? []).forEach((row) => {
      map[row.dia_semana] = row;
    });
    return map;
  },

  /** Conjunto de dias da semana (0=Dom..6=Sáb) em que a clínica está aberta. */
  async getClinicAvailabilityDays(clinicaId: string): Promise<Set<number>> {
    const map = await this.getClinicHours(clinicaId);
    const result = new Set<number>();
    Object.entries(map).forEach(([dia, info]) => {
      if (info && !info.fechado) result.add(Number(dia));
    });
    return result;
  },

  /**
   * Verifica se o profissional tem agenda livre em um intervalo
   * `[startDateTime, startDateTime + duration)`.
   */
  async checkProfessionalAvailability(
    profId: string,
    startDateTime: Date,
    durationMinutes: number
  ): Promise<boolean> {
    const dayStart = new Date(startDateTime);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(startDateTime);
    dayEnd.setHours(23, 59, 59, 999);

    const { data, error } = await supabase
      .from('agendamentos')
      .select('data_hora, servicos(duracao_minutos)')
      .eq('profissional_id', profId)
      .gte('data_hora', dayStart.toISOString())
      .lte('data_hora', dayEnd.toISOString())
      .neq('status', 'cancelado');
    if (error) throw error;

    const newStart = startDateTime.getTime();
    const newEnd = newStart + durationMinutes * 60 * 1000;

    for (const row of data ?? []) {
      const otherStart = new Date(row.data_hora).getTime();
      const otherDuration = row.servicos?.duracao_minutos ?? 60;
      const otherEnd = otherStart + otherDuration * 60 * 1000;
      if (newStart < otherEnd && newEnd > otherStart) return false;
    }
    return true;
  },

  async getMonthlyBlocks(
    clinicaId: string,
    profId: string | null,
    year: number,
    month: number,
  ) {
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0);
    let q = supabase
      .from('bloqueios_agenda')
      .select('*')
      .eq('clinica_id', clinicaId)
      .gte('data', isoDate(start))
      .lte('data', isoDate(end));
    if (profId) {
      q = q.or(`profissional_id.eq.${profId},profissional_id.is.null`);
    }
    const { data, error } = await q;
    if (error) throw error;
    return data ?? [];
  },

  async getProfessionalBlocksAndLunch(clinicaId: string, profId: string, date: Date) {
    const dateStr = isoDate(date);
    const dow = date.getDay();
    const [blocksRes, workRes, lunchRes] = await Promise.all([
      supabase
        .from('bloqueios_agenda')
        .select('*')
        .eq('clinica_id', clinicaId)
        .or(`profissional_id.eq.${profId},profissional_id.is.null`)
        .eq('data', dateStr),
      supabase
        .from('horarios_trabalho_profissional')
        .select('*')
        .eq('profissional_id', profId)
        .eq('clinica_id', clinicaId)
        .eq('dia_semana', dow)
        .maybeSingle(),
      supabase
        .from('horarios_almoco_profissional')
        .select('*')
        .eq('profissional_id', profId)
        .eq('clinica_id', clinicaId)
        .eq('dia_semana', dow)
        .eq('ativo', true)
        .maybeSingle(),
    ]);
    // Sem a resposta não dá para saber se o horário está livre (item 2.17).
    const erro = blocksRes.error ?? workRes.error ?? lunchRes.error;
    if (erro) throw erro;
    return {
      blocks: blocksRes.data ?? [],
      work: workRes.data ?? null,
      lunch: lunchRes.data ?? null,
    };
  },

  /**
   * Mesmo que `getProfessionalBlocksAndLunch`, para vários profissionais de uma vez:
   * 3 consultas no total (antes eram 3 por profissional). Devolve um mapa por id.
   */
  async getBlocksAndLunchForProfessionals(clinicaId: string, profIds: string[], date: Date) {
    const out: Record<string, { blocks: BloqueioAgendaRow[]; work: HorarioTrabalhoRow | null; lunch: HorarioAlmocoRow | null }> = {};
    if (profIds.length === 0) return out;
    const dateStr = isoDate(date);
    const dow = date.getDay();
    const lista = profIds.join(',');
    const [blocksRes, workRes, lunchRes] = await Promise.all([
      supabase
        .from('bloqueios_agenda')
        .select('*')
        .eq('clinica_id', clinicaId)
        .or(`profissional_id.in.(${lista}),profissional_id.is.null`)
        .eq('data', dateStr),
      supabase
        .from('horarios_trabalho_profissional')
        .select('*')
        .in('profissional_id', profIds)
        .eq('clinica_id', clinicaId)
        .eq('dia_semana', dow),
      supabase
        .from('horarios_almoco_profissional')
        .select('*')
        .in('profissional_id', profIds)
        .eq('clinica_id', clinicaId)
        .eq('dia_semana', dow)
        .eq('ativo', true),
    ]);
    const blocks = blocksRes.data ?? [];
    for (const id of profIds) {
      out[id] = {
        // Bloqueio sem profissional vale para todos (igual à consulta individual).
        blocks: blocks.filter((b) => b.profissional_id === id || b.profissional_id == null),
        work: (workRes.data ?? []).find((w) => w.profissional_id === id) ?? null,
        lunch: (lunchRes.data ?? []).find((l) => l.profissional_id === id) ?? null,
      };
    }
    return out;
  },

  async isDateBlocked(profId: string, date: Date): Promise<boolean> {
    const { data, error } = await supabase
      .from('bloqueios_agenda')
      .select('id')
      .eq('profissional_id', profId)
      .eq('data', isoDate(date))
      .eq('dia_todo', true);
    if (error) return false;
    return (data ?? []).length > 0;
  },

  async getOccupiedTimes(opts: {
    profId: string;
    date: Date;
    excludeId?: string;
    clientId?: string;
  }): Promise<OccupiedTime[]> {
    const start = new Date(opts.date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(opts.date);
    end.setHours(23, 59, 59, 999);

    // Usa RPC SECURITY DEFINER pra ver TODAS as clínicas do profissional, sem
    // depender de RLS (cliente não vê agendamentos de outros). Cobre conflito
    // cross-clínica no picker, antes do trigger barrar.
    const { data, error } = await supabase.rpc('get_professional_occupied_slots', {
      p_profissional: opts.profId,
      p_start_time: start.toISOString(),
      p_end_time: end.toISOString(),
    });
    if (error) throw error;

    const results: OccupiedTime[] = (data ?? []).map((r) => ({
      dateTime: new Date(r.data_hora),
      duration: r.duracao_minutos ?? 60,
      type: 'appointment',
    }));

    if (opts.clientId) {
      let cq = supabase
        .from('agendamentos')
        .select('id, data_hora, servicos(duracao_minutos)')
        .eq('cliente_id', opts.clientId)
        .gte('data_hora', start.toISOString())
        .lt('data_hora', end.toISOString())
        .neq('status', 'cancelado');
      if (opts.excludeId) cq = cq.neq('id', opts.excludeId);
      const { data: clientData } = await cq;
      (clientData ?? []).forEach((r) => {
        const dt = new Date(r.data_hora);
        if (!results.some((x) => x.dateTime.getTime() === dt.getTime())) {
          results.push({
            dateTime: dt,
            duration: r.servicos?.duracao_minutos ?? 60,
            type: 'appointment',
          });
        }
      });
    }
    return results;
  },

  async getAnyOccupiedTimes(date: Date, excludeId?: string): Promise<OccupiedTime[]> {
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(date);
    end.setHours(23, 59, 59, 999);
    let q = supabase
      .from('agendamentos')
      .select('id, data_hora, servicos(duracao_minutos)')
      .gte('data_hora', start.toISOString())
      .lt('data_hora', end.toISOString())
      .neq('status', 'cancelado');
    if (excludeId) q = q.neq('id', excludeId);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []).map((r) => ({
      dateTime: new Date(r.data_hora),
      duration: r.servicos?.duracao_minutos ?? 60,
    }));
  },

  /** IDs dos usuários com papel 'admin' (ativos) na clínica. */
  async getAdminIds(clinicaId: string): Promise<string[]> {
    const { data, error } = await supabase
      .from('profissional_clinicas')
      .select('profissional_id')
      .eq('clinica_id', clinicaId)
      .eq('papel', 'admin')
      .eq('ativo', true);
    if (error) throw error;
    return (data ?? []).map((r) => r.profissional_id);
  },

  /** Permissões granulares do profissional nesta clínica (mapa de flags). */
  async getPermissoes(profId: string, clinicaId: string): Promise<Record<string, boolean>> {
    const { data, error } = await supabase
      .from('profissional_clinicas')
      .select('permissoes')
      .eq('profissional_id', profId)
      .eq('clinica_id', clinicaId)
      .maybeSingle();
    if (error) throw error;
    return (data?.permissoes ?? {}) as Record<string, boolean>;
  },

  async setPermissoes(
    profId: string,
    clinicaId: string,
    permissoes: Record<string, boolean>,
  ): Promise<void> {
    const { error } = await supabase
      .from('profissional_clinicas')
      .update({ permissoes })
      .eq('profissional_id', profId)
      .eq('clinica_id', clinicaId);
    if (error) throw error;
  },

  async linkServices(profId: string, serviceIds: string[]) {
    // Insere primeiro e só depois tira os desmarcados: uma falha no meio não apaga tudo.
    if (serviceIds.length > 0) {
      const { error } = await supabase
        .from('profissional_servicos')
        .upsert(serviceIds.map((sid) => ({ profissional_id: profId, servico_id: sid })), {
          onConflict: 'profissional_id,servico_id',
          ignoreDuplicates: true,
        });
      if (error) throw error;
    }
    let remover = supabase.from('profissional_servicos').delete().eq('profissional_id', profId);
    if (serviceIds.length > 0) remover = remover.not('servico_id', 'in', `(${serviceIds.join(',')})`);
    const { error: delErr } = await remover;
    if (delErr) throw delErr;
  },

  async linkPackages(profId: string, packageIds: string[]) {
    // Insere primeiro e só depois tira os desmarcados: uma falha no meio não apaga tudo.
    if (packageIds.length > 0) {
      const { error } = await supabase
        .from('profissional_pacotes')
        .upsert(packageIds.map((pid) => ({ profissional_id: profId, pacote_id: pid })), {
          onConflict: 'profissional_id,pacote_id',
          ignoreDuplicates: true,
        });
      if (error) throw error;
    }
    let remover = supabase.from('profissional_pacotes').delete().eq('profissional_id', profId);
    if (packageIds.length > 0) remover = remover.not('pacote_id', 'in', `(${packageIds.join(',')})`);
    const { error: delErr } = await remover;
    if (delErr) throw delErr;
  },

  async getLinkedServiceIds(profId: string): Promise<string[]> {
    const { data, error } = await supabase
      .from('profissional_servicos')
      .select('servico_id')
      .eq('profissional_id', profId);
    if (error) throw error;
    return (data ?? []).map((r) => r.servico_id);
  },

  async getLinkedPackageIds(profId: string): Promise<string[]> {
    const { data, error } = await supabase
      .from('profissional_pacotes')
      .select('pacote_id')
      .eq('profissional_id', profId);
    if (error) throw error;
    return (data ?? []).map((r) => r.pacote_id);
  },

  async update(id: string, input: Partial<ProfessionalModel>) {
    const payload: TablesUpdate<'perfis'> = {};
    if (input.nomeCompleto !== undefined) payload.nome_completo = input.nomeCompleto;
    if (input.telefone !== undefined) payload.telefone = input.telefone;
    if (input.cargo !== undefined) payload.cargo = input.cargo;
    if (input.tipo !== undefined) payload.tipo = input.tipo;
    if (input.avatarUrl !== undefined) payload.avatar_url = input.avatarUrl;
    if (input.observacoesInternas !== undefined)
      payload.observacoes_internas = input.observacoesInternas;
    if (input.ativo !== undefined) payload.ativo = input.ativo;
    if (input.comissaoProdutosPercentual !== undefined)
      payload.comissao_produtos_percentual = input.comissaoProdutosPercentual;
    if (input.comissaoAgendamentosPercentual !== undefined)
      payload.comissao_agendamentos_percentual = input.comissaoAgendamentosPercentual;
    const { error } = await supabase.from('perfis').update(payload).eq('id', id);
    if (error) throw error;
  },

  /** Cria novo profissional/admin com usuário/auth via RPC e upload de avatar.
   * Vincula automaticamente à clínica indicada via `profissional_clinicas`. */
  async createWithAuth(input: {
    clinicaId: string;
    nomeCompleto: string;
    email: string;
    password: string;
    cargo: string;
    telefone: string;
    tipo: 'profissional' | 'admin';
    papel?: 'admin' | 'profissional' | 'parceiro';
    avatarFile?: File | null;
    observacoesInternas?: string;
    ativo?: boolean;
    comissaoAgendamentosPercentual: number;
    comissaoProdutosPercentual: number;
  }) {
    let avatarUrl: string | null = null;
    if (input.avatarFile) {
      try {
        avatarUrl = await enviarImagemPublica('perfis', input.clinicaId, input.avatarFile, {
          prefixo: 'avatar',
          maxDim: 512,
        });
      } catch (e) {
        console.warn('Falha upload avatar profissional:', e);
      }
    }
    const papel = input.papel ?? (input.tipo === 'admin' ? 'admin' : 'profissional');
    const { error } = await supabase.rpc('register_user_as_admin', {
      p_nome: input.nomeCompleto,
      p_email: input.email,
      p_password: input.password,
      p_cargo: input.cargo,
      p_telefone: input.telefone,
      p_tipo: input.tipo,
      p_clinica: input.clinicaId,
      p_papel: papel,
      p_avatar_url: avatarUrl ?? undefined,
      p_observacoes: input.observacoesInternas ?? '',
      p_ativo: input.ativo ?? true,
      p_comissao_agendamentos_percentual: input.comissaoAgendamentosPercentual,
      p_comissao_produtos_percentual: input.comissaoProdutosPercentual,
    });
    if (error) throw error;
  },

  /** Avatar da profissional enviado pela clínica (pasta da clínica). */
  async uploadAvatar(clinicaId: string, original: File): Promise<string> {
    return enviarImagemPublica('perfis', clinicaId, original, { prefixo: 'avatar', maxDim: 512 });
  },

  /** Salva a semana inteira de uma vez (1 requisição em vez de 7). */
  async upsertWorkingHours(
    profId: string,
    clinicaId: string,
    rows: Array<{ diaSemana: number; horaInicio: string; horaFim: string; fechado: boolean }>,
  ) {
    if (rows.length === 0) return;
    const { error } = await supabase.from('horarios_trabalho_profissional').upsert(
      rows.map((r) => ({
        profissional_id: profId,
        clinica_id: clinicaId,
        dia_semana: r.diaSemana,
        hora_inicio: r.horaInicio,
        hora_fim: r.horaFim,
        fechado: r.fechado,
      })),
      { onConflict: 'profissional_id,clinica_id,dia_semana' },
    );
    if (error) throw error;
  },

  /** Salva o almoço da semana inteira de uma vez (1 requisição em vez de 7). */
  async upsertLunchHours(
    profId: string,
    clinicaId: string,
    rows: Array<{ diaSemana: number; horaInicio: string; horaFim: string; ativo: boolean }>,
  ) {
    if (rows.length === 0) return;
    const { error } = await supabase.from('horarios_almoco_profissional').upsert(
      rows.map((r) => ({
        profissional_id: profId,
        clinica_id: clinicaId,
        dia_semana: r.diaSemana,
        hora_inicio: r.horaInicio,
        hora_fim: r.horaFim,
        ativo: r.ativo,
      })),
      { onConflict: 'profissional_id,clinica_id,dia_semana' },
    );
    if (error) throw error;
  },

  async addAgendaBlock(input: {
    clinicaId: string;
    profissionalId: string;
    data: string;
    horaInicio?: string;
    horaFim?: string;
    diaTodo?: boolean;
    motivo?: string;
  }) {
    const { error } = await supabase.from('bloqueios_agenda').insert({
      clinica_id: input.clinicaId,
      profissional_id: input.profissionalId,
      data: input.data,
      hora_inicio: input.horaInicio,
      hora_fim: input.horaFim,
      dia_todo: input.diaTodo ?? false,
      motivo: input.motivo,
    });
    if (error) throw error;
  },

  async removeAgendaBlock(id: string) {
    const { error } = await supabase.from('bloqueios_agenda').delete().eq('id', id);
    if (error) throw error;
  },

  /** Lista bloqueios do profissional a partir de uma data (ISO yyyy-MM-dd). */
  async listAgendaBlocks(clinicaId: string, profId: string, fromDateIso?: string) {
    let q = supabase
      .from('bloqueios_agenda')
      .select('*')
      .eq('clinica_id', clinicaId)
      .eq('profissional_id', profId)
      .order('data', { ascending: true });
    if (fromDateIso) q = q.gte('data', fromDateIso);
    const { data, error } = await q;
    if (error) throw error;
    return data ?? [];
  },

  // util re-exposed
  parseTimeToDate,
  isoDate,
};
