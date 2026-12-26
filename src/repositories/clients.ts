import { supabase } from '@/lib/supabase';
import type { Database, Json } from '@/types/database';
import type { ProfileModel, UserType } from '@/types/models';
import { PERFIL_COLS } from '@/repositories/professionals';

import { enviarImagemPublica } from '@/lib/uploadPublico';
import type { LinhaImportar } from '@/features/importacao/planilhaClientes';
import { unwrap } from '@/lib/appError';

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
  /** ISO da última data_hora de qualquer agendamento (qualquer status). */
  /** Último atendimento concluído. */
  ultimoAgendamento?: string | null;
  /** Próximo horário marcado (pendente ou confirmado). */
  proximoAgendamento?: string | null;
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

/** Cliente como chega da tabela `perfis` ou das RPCs de busca e listagem. */
type ClienteLinha = {
  id: string;
  nome_completo: string;
  email?: string | null;
  telefone?: string | null;
  tipo?: string | null;
  cargo?: string | null;
  avatar_url?: string | null;
  criado_em?: string | null;
  data_nascimento?: string | null;
};
type ClienteStatsLinha = Database['public']['Functions']['listar_clientes_clinica']['Returns'][number];

const mapClient = (row: ClienteLinha): ProfileModel => ({
  id: row.id,
  nomeCompleto: row.nome_completo,
  // Cliente de outra clínica vem da busca sem e-mail nem telefone (nome abreviado).
  email: emailDeVerdade(row.email),
  telefone: row.telefone,
  tipo: row.tipo as UserType,
  cargo: row.cargo,
  avatarUrl: row.avatar_url,
  criadoEm: row.criado_em,
  dataNascimento: row.data_nascimento ?? null,
});

export const clientsRepo = {
  /**
   * Busca de clientes pela equipe da clínica (RPC `buscar_clientes`): clientes
   * da clínica por nome/e-mail/telefone parcial; clientes de fora só aparecem
   * com e-mail ou telefone exatos, com o nome abreviado e sem contato. A busca
   * por contato tem limite por clínica por hora (o banco recusa com aviso).
   */
  async list(search: string | undefined, clinicaId: string): Promise<ClienteBusca[]> {
    const data = await unwrap(supabase.rpc('buscar_clientes', {
      p_clinica: clinicaId,
      p_termo: sanitizeSearch(search) || undefined,
    }));
    return (data ?? []).map((row) => ({ ...mapClient(row), vinculado: row.vinculado !== false }));
  },

  /**
   * Pede à cliente de fora para virar cliente da clínica. Ela recebe um aviso no
   * app e aceita ou recusa. Devolve o id do pedido (o mesmo, se já houver um pendente).
   */
  async solicitarVinculo(clinicaId: string, clienteId: string): Promise<string> {
    const data = await unwrap(supabase.rpc('solicitar_vinculo_cliente', {
      p_clinica: clinicaId,
      p_cliente: clienteId,
    }));
    return data as string;
  },

  /** Pedidos de clínicas que a cliente logada ainda não respondeu. */
  async meusPedidosVinculo(): Promise<PedidoVinculo[]> {
    const data = await unwrap(supabase.rpc('meus_pedidos_vinculo'));
    return (data ?? []).map((r) => ({
      id: r.id,
      clinicaId: r.clinica_id,
      clinicaNome: r.clinica_nome,
      clinicaLogo: r.clinica_logo ?? null,
      criadoEm: r.criado_em,
    }));
  },

  /** A cliente aceita ou recusa o pedido da clínica. */
  async responderPedidoVinculo(pedidoId: string, aceitar: boolean) {
    await unwrap(supabase.rpc('responder_vinculo_clinica', {
      p_pedido: pedidoId,
      p_aceitar: aceitar,
    }));
  },

  async getById(id: string) {
    const data = await unwrap(supabase.from('perfis').select(`${PERFIL_COLS}, data_nascimento`).eq('id', id).maybeSingle());
    return data ? mapClient(data) : null;
  },

  /** Clientes da clínica (quem tem agendamento nela) com último atendimento e se
   * já concluiu algum. O banco calcula tudo (RPC `listar_clientes_clinica`): uma linha
   * por cliente, lida em blocos de 1.000 (limite por resposta do PostgREST).
   * Usado em AdminClientesPage. */
  async listWithStats(clinicaId: string): Promise<ClientWithStats[]> {
    const BLOCO = 1000;
    const rows: ClienteStatsLinha[] = [];
    for (let de = 0; ; de += BLOCO) {
      const data = await unwrap(supabase
        .rpc('listar_clientes_clinica', { p_clinica: clinicaId })
        .range(de, de + BLOCO - 1));
      rows.push(...(data ?? []));
      if (!data || data.length < BLOCO) break;
    }
    return rows.map((row) => ({
      ...mapClient(row),
      ativo: row.ativo ?? true,
      ultimoAgendamento: row.ultimo_agendamento ?? null,
      proximoAgendamento: row.proximo_agendamento ?? null,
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
    avatarFile?: File | null;
    observacoes?: string;
    /** AAAA-MM-DD, opcional (item 12.3). */
    dataNascimento?: string;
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
    const clienteId = await unwrap(supabase.rpc('cadastrar_cliente_clinica', {
      p_clinica: input.clinicaId,
      p_email: input.email,
      // A equipe não define senha: com e-mail, a cliente recebe o link para
      // criar a dela (auditoria 12/12, V6). O banco ignora este campo.
      p_password: '',
      p_nome: input.nomeCompleto,
      p_telefone: input.telefone,
      p_avatar_url: avatarUrl ?? undefined,
      p_observacoes: input.observacoes ?? '',
    }));
    // A data vai à parte: o banco só preenche uma data vazia (12.3).
    if (input.dataNascimento && clienteId) {
      await unwrap(supabase.rpc('preencher_nascimento_cliente', {
        p_clinica: input.clinicaId,
        p_cliente: clienteId,
        p_data: input.dataNascimento,
      }));
    }
  },

  /** Importa até 50 linhas da planilha (RPC importar_clientes; só o admin). */
  async importar(clinicaId: string, linhas: LinhaImportar[]): Promise<ResultadoImportacao[]> {
    const data = await unwrap(supabase.rpc('importar_clientes', { p_clinica: clinicaId, p_linhas: linhas as unknown as Json }));
    return (data ?? []).map((r) => ({
      linha: r.linha,
      resultado: r.resultado as ResultadoImportacao['resultado'],
      motivo: r.motivo ?? null,
      clienteId: r.cliente_id ?? null,
    }));
  },

  /** Observações da clínica sobre a cliente (só a equipe da clínica lê). */
  async getObservacoes(clinicaId: string, clienteId: string): Promise<string | null> {
    const data = await unwrap(supabase
      .from('clinica_cliente_notas')
      .select('observacoes')
      .eq('clinica_id', clinicaId)
      .eq('cliente_id', clienteId)
      .maybeSingle());
    return data?.observacoes ?? null;
  },

  /** Grava as observações da clínica; texto vazio apaga. */
  async salvarObservacoes(clinicaId: string, clienteId: string, texto: string) {
    await unwrap(supabase.rpc('salvar_observacoes_cliente', {
      p_clinica: clinicaId,
      p_cliente: clienteId,
      p_texto: texto,
    }));
  },

  /**
   * O que a clínica pode corrigir nesta cliente (T-30). O perfil é um só para todas
   * as clínicas, e o e-mail é o login de quem já entrou no app.
   */
  async edicaoPermitida(clinicaId: string, clienteId: string): Promise<{ dados: boolean; email: boolean }> {
    const r = (await unwrap(supabase.rpc('edicao_da_cliente', { p_clinica: clinicaId, p_cliente: clienteId }))) as
      | { dados?: boolean; email?: boolean }
      | null;
    return { dados: !!r?.dados, email: !!r?.email };
  },

  /** Corrige nome, telefone e e-mail; sem `email`, o e-mail fica como está. */
  async editar(clinicaId: string, clienteId: string, dados: { nome: string; telefone: string; email?: string }) {
    await unwrap(supabase.rpc('editar_cliente', {
      p_clinica: clinicaId,
      p_cliente: clienteId,
      p_nome: dados.nome,
      p_telefone: dados.telefone,
      p_email: dados.email,
    }));
  },

  /** Põe o e-mail real de quem foi importada sem e-mail. */
  async definirEmail(clinicaId: string, clienteId: string, email: string) {
    await unwrap(supabase.rpc('definir_email_cliente', {
      p_clinica: clinicaId,
      p_cliente: clienteId,
      p_email: email,
    }));
  },
};

