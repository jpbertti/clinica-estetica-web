import { supabase } from '@/lib/supabase';
import type { ProfileModel } from '@/types/models';
import { PERFIL_COLS } from '@/repositories/professionals';
import { otimizarImagem, CACHE_UPLOAD } from '@/features/fotos/utils/compressImage';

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

export const clientsRepo = {
  /**
   * Busca de clientes pela equipe da clínica (RPC `buscar_clientes`): clientes
   * da clínica por nome/e-mail/telefone parcial; clientes de fora só aparecem
   * com e-mail ou telefone exatos (evita listar a base inteira da plataforma).
   */
  async list(search: string | undefined, clinicaId: string): Promise<ProfileModel[]> {
    const { data, error } = await supabase.rpc('buscar_clientes', {
      p_clinica: clinicaId,
      p_termo: sanitizeSearch(search) || null,
    });
    if (error) throw error;
    return (data ?? []).map(mapClient);
  },

  async getById(id: string) {
    const { data, error } = await supabase.from('perfis').select(PERFIL_COLS).eq('id', id).maybeSingle();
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
      .select(PERFIL_COLS)
      .single();
    if (error) throw error;
    return mapClient(data);
  },

  /** Clientes da clínica (quem tem agendamento nela) com último atendimento e se
   * já concluiu algum. O banco calcula tudo (RPC `listar_clientes_clinica`): uma linha
   * por cliente, lida em blocos de 1.000 (limite por resposta do PostgREST).
   * Usado em AdminClientesPage. */
  async listWithStats(clinicaId: string): Promise<ClientWithStats[]> {
    const BLOCO = 1000;
    const rows: any[] = [];
    for (let de = 0; ; de += BLOCO) {
      const { data, error } = await supabase
        .rpc('listar_clientes_clinica', { p_clinica: clinicaId })
        .range(de, de + BLOCO - 1);
      if (error) throw error;
      rows.push(...(data ?? []));
      if (!data || data.length < BLOCO) break;
    }
    return rows.map((row: any) => ({
      ...mapClient(row),
      ativo: row.ativo ?? true,
      observacoes: row.observacoes,
      ultimoAgendamento: row.ultimo_agendamento ?? null,
      temConcluido: !!row.tem_concluido,
    }));
  },


  /** Cria cliente com usuário/auth via RPC `registerProfessionalAsAdmin`
   * (mesma RPC usada pelo Flutter). Faz upload do avatar opcional. */
  async createWithAuth(input: {
    /** Clínica de quem cadastra: o banco só deixa a equipe dela criar a cliente. */
    clinicaId: string;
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
        const avatar = await otimizarImagem(input.avatarFile, 512);
        const ext = avatar.name.split('.').pop()?.toLowerCase() || 'png';
        const fileName = `avatar_${input.email.replace(/[^a-z0-9]/gi, '_')}_${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('perfis')
          .upload(fileName, avatar, { cacheControl: CACHE_UPLOAD, upsert: false });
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
      // Cliente é global (sem vínculo); a clínica só autoriza quem cadastra.
      p_clinica: input.clinicaId,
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
