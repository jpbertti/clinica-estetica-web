import { supabase } from '@/lib/supabase';
import type { ProfileModel } from '@/types/models';

export interface ClientWithStats extends ProfileModel {
  ativo: boolean;
  observacoes?: string | null;
  /** ISO da última data_hora de qualquer agendamento (qualquer status). */
  ultimoAgendamento?: string | null;
  /** True se possui pelo menos 1 agendamento status=concluido. */
  temConcluido: boolean;
}

/** Limpa o termo de busca para uso seguro no `.or()` do PostgREST (vírgula/parênteses
 *  são separadores da sintaxe do filtro). */
function sanitizeSearch(search?: string): string {
  return (search ?? '').trim().replace(/[,()]/g, ' ').trim();
}

const mapClient = (row: any): ProfileModel => ({
  id: row.id,
  nomeCompleto: row.nome_completo,
  email: row.email,
  telefone: row.telefone,
  tipo: row.tipo,
  cargo: row.cargo,
  avatarUrl: row.avatar_url,
  criadoEm: row.criado_em,
});

const mapClientWithStats = (row: any): ClientWithStats => {
  const ags: any[] = row.agendamentos ?? [];
  ags.sort((a, b) => (b.data_hora ?? '').localeCompare(a.data_hora ?? ''));
  return {
    ...mapClient(row),
    ativo: row.ativo ?? true,
    observacoes: row.observacoes,
    ultimoAgendamento: ags[0]?.data_hora ?? null,
    temConcluido: ags.some((a) => a.status === 'concluido'),
  };
};

export const clientsRepo = {
  /**
   * Lista clientes. Clientes são GLOBAIS (sem `clinica_id` em `perfis`), então
   * essa listagem é a base de todos os usuários `tipo='cliente'`. Se `clinicaId`
   * for passado, filtra para clientes que JÁ AGENDARAM nessa clínica.
   */
  async list(search?: string, clinicaId?: string): Promise<ProfileModel[]> {
    if (clinicaId) {
      // Clientes com pelo menos 1 agendamento na clínica.
      const { data: ag, error: e1 } = await supabase
        .from('agendamentos')
        .select('cliente_id')
        .eq('clinica_id', clinicaId);
      if (e1) throw e1;
      const ids = Array.from(new Set((ag ?? []).map((r: any) => r.cliente_id)));
      if (ids.length === 0) return [];
      let q = supabase
        .from('perfis')
        .select('*')
        .in('id', ids)
        .eq('tipo', 'cliente')
        .eq('ativo', true)
        .order('nome_completo');
      const term = sanitizeSearch(search);
      if (term) {
        q = q.or(`nome_completo.ilike.%${term}%,telefone.ilike.%${term}%,email.ilike.%${term}%`);
      }
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []).map(mapClient);
    }
    let q = supabase
      .from('perfis')
      .select('*')
      .eq('tipo', 'cliente')
      .eq('ativo', true)
      .order('nome_completo');
    const term = sanitizeSearch(search);
    if (term) {
      q = q.or(`nome_completo.ilike.%${term}%,telefone.ilike.%${term}%,email.ilike.%${term}%`);
    }
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []).map(mapClient);
  },

  async getById(id: string) {
    const { data, error } = await supabase.from('perfis').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return data ? mapClient(data) : null;
  },

  async create(input: { nomeCompleto: string; email: string; telefone?: string }) {
    const { data, error } = await supabase
      .from('perfis')
      .insert({
        nome_completo: input.nomeCompleto,
        email: input.email,
        telefone: input.telefone,
        tipo: 'cliente',
      })
      .select('*')
      .single();
    if (error) throw error;
    return mapClient(data);
  },

  /** Lista clientes (escopados por clínica) com join de agendamentos da clínica
   * pra derivar "novo" / último atendimento. Usado em AdminClientesPage. */
  async listWithStats(clinicaId: string): Promise<ClientWithStats[]> {
    // Pega os ids de clientes com agendamento nesta clínica
    const { data: ag, error: e1 } = await supabase
      .from('agendamentos')
      .select('cliente_id, data_hora, status')
      .eq('clinica_id', clinicaId);
    if (e1) throw e1;
    const idsSet = new Set((ag ?? []).map((r: any) => r.cliente_id));
    if (idsSet.size === 0) return [];

    const { data, error } = await supabase
      .from('perfis')
      .select('*')
      .in('id', Array.from(idsSet))
      .eq('tipo', 'cliente')
      .order('nome_completo');
    if (error) throw error;

    // Agrupa agendamentos da clínica por cliente para popular stats.
    const byClient = new Map<string, any[]>();
    (ag ?? []).forEach((r: any) => {
      const arr = byClient.get(r.cliente_id) ?? [];
      arr.push(r);
      byClient.set(r.cliente_id, arr);
    });
    return (data ?? []).map((row: any) =>
      mapClientWithStats({ ...row, agendamentos: byClient.get(row.id) ?? [] }),
    );
  },

  /** Cria cliente com usuário/auth via RPC `registerProfessionalAsAdmin`
   * (mesma RPC usada pelo Flutter). Faz upload do avatar opcional. */
  async createWithAuth(input: {
    nomeCompleto: string;
    email: string;
    telefone: string;
    password: string;
    avatarFile?: File | null;
    observacoes?: string;
  }) {
    let avatarUrl: string | null = null;
    if (input.avatarFile) {
      try {
        const ext = input.avatarFile.name.split('.').pop()?.toLowerCase() || 'png';
        const fileName = `avatar_${input.email.replace(/[^a-z0-9]/gi, '_')}_${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('perfis')
          .upload(fileName, input.avatarFile, { cacheControl: '3600', upsert: false });
        if (!upErr) {
          const { data } = supabase.storage.from('perfis').getPublicUrl(fileName);
          avatarUrl = data.publicUrl;
        }
      } catch (e) {
        console.warn('Falha upload avatar cliente:', e);
      }
    }
    const { error } = await supabase.rpc('register_user_as_admin', {
      p_nome: input.nomeCompleto,
      p_email: input.email,
      p_password: input.password,
      p_cargo: 'Cliente',
      p_telefone: input.telefone,
      p_tipo: 'cliente',
      // Clientes são globais — sem vínculo de clínica nem papel.
      p_clinica: null,
      p_papel: 'profissional',
      p_avatar_url: avatarUrl,
      p_observacoes: input.observacoes ?? '',
      p_ativo: true,
      p_comissao_agendamentos_percentual: 0,
      p_comissao_produtos_percentual: 0,
    });
    if (error) throw error;
  },

  async setActive(id: string, ativo: boolean) {
    const { error } = await supabase.from('perfis').update({ ativo }).eq('id', id);
    if (error) throw error;
  },

  async update(id: string, input: Partial<ProfileModel> & { observacoes?: string }) {
    const { error } = await supabase
      .from('perfis')
      .update({
        nome_completo: input.nomeCompleto,
        telefone: input.telefone,
        avatar_url: input.avatarUrl,
        observacoes: (input as any).observacoes,
      })
      .eq('id', id);
    if (error) throw error;
  },
};

/** Gera senha temporária de 12 chars sem caracteres ambíguos (0/O, 1/l/I). */
export function generateTempPassword(length = 12): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}
