import { supabase } from '@/lib/supabase';
import type { ProfileModel } from '@/types/models';
import { PERFIL_COLS } from '@/repositories/professionals';

import { enviarImagemPublica } from '@/lib/uploadPublico';
import type { LinhaImportar } from '@/features/importacao/planilhaClientes';

/** Resultado de uma linha da importação (item 5.4). */
export interface ResultadoImportacao {
  linha: number;
  resultado: 'criado' | 'ja_cliente' | 'pedido_enviado' | 'erro';
  motivo: string | null;
  clienteId: string | null;
}

/** Cliente importada sem e-mail tem um interno (@importado.invalid): não é mostrado. */
export function emailDeVerdade(email: string | null | undefined): string {
  const e = email ?? '';
  return /@importado\.invalid$/i.test(e.trim()) ? '' : e;
}

export interface ClientWithStats extends ProfileModel {
  ativo: boolean;
  observacoes?: string | null;
  /** ISO da última data_hora de qualquer agendamento (qualquer status). */
  ultimoAgendamento?: string | null;
  /** True se possui pelo menos 1 agendamento status=concluido. */
  temConcluido: boolean;
}

/** Resultado da busca da equipe: `vinculado` diz se a pessoa já é cliente da clínica. */
export interface ClienteBusca extends ProfileModel {
  /** False: cliente de fora, achada por e-mail ou telefone exatos. Só agenda depois de aceitar o pedido. */
  vinculado: boolean;
}

/** Pedido de uma clínica para a cliente logada (aceitar ou recusar). */
export interface PedidoVinculo {
  id: string;
  clinicaId: string;
  clinicaNome: string;
  clinicaLogo: string | null;
  criadoEm: string;
}

/** Limpa o termo de busca para uso seguro no `.or()` do PostgREST (vírgula/parênteses
 *  são separadores da sintaxe do filtro). */
function sanitizeSearch(search?: string): string {
  return (search ?? '').trim().replace(/[,()]/g, ' ').trim();
}

const mapClient = (row: any): ProfileModel => ({
  id: row.id,
  nomeCompleto: row.nome_completo,
  // A busca não traz o e-mail de cliente de outra clínica achado pelo telefone.
  email: emailDeVerdade(row.email),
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
  async list(search: string | undefined, clinicaId: string): Promise<ClienteBusca[]> {
    const { data, error } = await supabase.rpc('buscar_clientes', {
      p_clinica: clinicaId,
      p_termo: sanitizeSearch(search) || null,
    });
    if (error) throw error;
    return (data ?? []).map((row: any) => ({ ...mapClient(row), vinculado: row.vinculado !== false }));
  },

  /**
   * Pede à cliente de fora para virar cliente da clínica. Ela recebe um aviso no
   * app e aceita ou recusa. Devolve o id do pedido (o mesmo, se já houver um pendente).
   */
  async solicitarVinculo(clinicaId: string, clienteId: string): Promise<string> {
    const { data, error } = await supabase.rpc('solicitar_vinculo_cliente', {
      p_clinica: clinicaId,
      p_cliente: clienteId,
    });
    if (error) throw error;
    return data as string;
  },

  /** Pedidos de clínicas que a cliente logada ainda não respondeu. */
  async meusPedidosVinculo(): Promise<PedidoVinculo[]> {
    const { data, error } = await supabase.rpc('meus_pedidos_vinculo');
    if (error) throw error;
    return (data ?? []).map((r: any) => ({
      id: r.id,
      clinicaId: r.clinica_id,
      clinicaNome: r.clinica_nome,
      clinicaLogo: r.clinica_logo ?? null,
      criadoEm: r.criado_em,
    }));
  },

  /** A cliente aceita ou recusa o pedido da clínica. */
  async responderPedidoVinculo(pedidoId: string, aceitar: boolean) {
    const { error } = await supabase.rpc('responder_vinculo_clinica', {
      p_pedido: pedidoId,
      p_aceitar: aceitar,
    });
    if (error) throw error;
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
        avatarUrl = await enviarImagemPublica('perfis', input.clinicaId, input.avatarFile, {
          prefixo: 'avatar',
          maxDim: 512,
        });
      } catch (e) {
        console.warn('Falha upload avatar cliente:', e);
      }
    }
    // Cadastra já vinculada à clínica (o banco confere se quem chama é da equipe).
    const { error } = await supabase.rpc('cadastrar_cliente_clinica', {
      p_clinica: input.clinicaId,
      p_email: input.email,
      p_password: input.password,
      p_nome: input.nomeCompleto,
      p_telefone: input.telefone,
      p_avatar_url: avatarUrl,
      p_observacoes: input.observacoes ?? '',
    });
    if (error) throw error;
  },

  /** Importa até 50 linhas da planilha (RPC importar_clientes; só o admin). */
  async importar(clinicaId: string, linhas: LinhaImportar[]): Promise<ResultadoImportacao[]> {
    const { data, error } = await supabase.rpc('importar_clientes', { p_clinica: clinicaId, p_linhas: linhas });
    if (error) throw error;
    return ((data ?? []) as any[]).map((r) => ({
      linha: r.linha,
      resultado: r.resultado,
      motivo: r.motivo ?? null,
      clienteId: r.cliente_id ?? null,
    }));
  },

  /** Põe o e-mail real de quem foi importada sem e-mail. */
  async definirEmail(clinicaId: string, clienteId: string, email: string) {
    const { error } = await supabase.rpc('definir_email_cliente', {
      p_clinica: clinicaId,
      p_cliente: clienteId,
      p_email: email,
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
