// Evolução por sessão (item 11.3). A escrita é só por função do banco
// (salvar_evolucao e adicionar_adendo_evolucao); a equipe lê pela RLS e a
// cliente por minhas_evolucoes, sem os parâmetros do aparelho.
import type { QueryData } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';
import type { Json } from '@/types/database';
import { auditoriaAcessoRepo } from './auditoriaAcesso';
import {
  lerMapa,
  quantidadeTexto,
  UNIDADES,
  type Evolucao,
  type ParametroEvolucao,
  type ProdutoEvolucao,
  type Unidade,
  paraSalvar,
} from '@/features/evolucao/evolucao';

const SELECT = `
  *,
  profissional:perfis!profissional_id ( nome_completo ),
  produtos:evolucao_produtos ( * ),
  adendos:evolucao_adendos ( *, autor:perfis!autor_id ( nome_completo ) )
`;

const _consulta = () => supabase.from('evolucoes').select(SELECT);
type Linha = QueryData<ReturnType<typeof _consulta>>[number];

const unidade = (u: string | null | undefined): Unidade | '' =>
  u && (UNIDADES as readonly string[]).includes(u) ? (u as Unidade) : '';

function lerParametros(j: Json): ParametroEvolucao[] {
  if (!Array.isArray(j)) return [];
  return j.flatMap((x) =>
    x && typeof x === 'object' && !Array.isArray(x) && typeof x.nome === 'string'
      ? [{ nome: x.nome, valor: typeof x.valor === 'string' ? x.valor : '' }]
      : [],
  );
}

const lerProduto = (p: {
  produto: string;
  lote: string | null;
  validade: string | null;
  quantidade: number | null;
  unidade: string | null;
  insumo_id?: string | null;
  lote_id?: string | null;
}): ProdutoEvolucao => ({
  produto: p.produto,
  lote: p.lote ?? '',
  validade: p.validade ?? '',
  quantidade: quantidadeTexto(p.quantidade),
  unidade: unidade(p.unidade),
  ...(p.insumo_id ? { insumoId: p.insumo_id, loteId: p.lote_id ?? '' } : {}),
});

const mapRow = (r: Linha): Evolucao => ({
  id: r.id,
  clinicaId: r.clinica_id,
  clienteId: r.cliente_id,
  agendamentoId: r.agendamento_id,
  profissionalId: r.profissional_id,
  profissionalNome: r.profissional?.nome_completo ?? null,
  servicoNome: r.servico_nome,
  dataAtendimento: r.data_atendimento,
  procedimento: r.procedimento,
  areas: r.areas ?? [],
  parametros: lerParametros(r.parametros),
  intercorrencias: r.intercorrencias,
  orientacoes: r.orientacoes,
  produtos: [...(r.produtos ?? [])].sort((a, b) => a.ordem - b.ordem).map(lerProduto),
  mapa: lerMapa(r.mapa),
  adendos: [...(r.adendos ?? [])]
    .sort((a, b) => a.criado_em.localeCompare(b.criado_em))
    .map((a) => ({ id: a.id, texto: a.texto, autorNome: a.autor?.nome_completo ?? null, criadoEm: a.criado_em })),
  criadoEm: r.criado_em,
  fechaEm: r.fecha_em,
});

/** Avisa o log de acesso (LGPD) do que chegou à tela. */
function lidas(rows: Evolucao[]): Evolucao[] {
  void auditoriaAcessoRepo.registrarLeitura('evolucao', rows.map((r) => r.id));
  return rows;
}

/** O que a cliente vê (sem os parâmetros do aparelho). */
export interface EvolucaoDaCliente {
  id: string;
  clinicaNome: string | null;
  dataAtendimento: string;
  profissionalNome: string | null;
  servicoNome: string | null;
  procedimento: string | null;
  areas: string[];
  intercorrencias: string | null;
  orientacoes: string | null;
  produtos: ProdutoEvolucao[];
  adendos: { texto: string; criadoEm: string }[];
}

export interface ResultadoLote {
  evolucaoId: string;
  clienteId: string;
  clienteNome: string | null;
  dataAtendimento: string;
  profissionalNome: string | null;
  produto: string;
  lote: string;
  validade: string | null;
  quantidade: number | null;
  unidade: string | null;
}

/** Produto já usado na clínica, para sugerir ao digitar. */
export interface ProdutoRecente {
  produto: string;
  lote: string;
  validade: string;
  unidade: Unidade | '';
}

export const evolucoesRepo = {
  async porAgendamento(agendamentoId: string): Promise<Evolucao | null> {
    const data = await unwrap(supabase.from('evolucoes').select(SELECT).eq('agendamento_id', agendamentoId).maybeSingle());
    return data ? lidas([mapRow(data)])[0] : null;
  },

  async daCliente(clinicaId: string, clienteId: string): Promise<Evolucao[]> {
    const data = await unwrap(supabase
      .from('evolucoes')
      .select(SELECT)
      .eq('clinica_id', clinicaId)
      .eq('cliente_id', clienteId)
      .order('data_atendimento', { ascending: false }));
    return lidas((data ?? []).map(mapRow));
  },

  /** Dos agendamentos dados, quais já têm evolução. */
  async agendamentosComEvolucao(agendamentoIds: string[]): Promise<Set<string>> {
    const ids = [...new Set(agendamentoIds)];
    if (!ids.length) return new Set();
    const com = new Set<string>();
    // Lotes de 200 para a URL não crescer demais.
    for (let i = 0; i < ids.length; i += 200) {
      const data = await unwrap(supabase.from('evolucoes').select('agendamento_id').in('agendamento_id', ids.slice(i, i + 200)));
      for (const r of data ?? []) if (r.agendamento_id) com.add(r.agendamento_id);
    }
    return com;
  },

  /** Parâmetros da última evolução da cliente no mesmo serviço (para repetir). */
  async ultimosParametros(clienteId: string, servicoId: string, semAgendamento: string): Promise<ParametroEvolucao[]> {
    const data = await unwrap(supabase
      .from('evolucoes')
      .select('parametros, agendamento_id')
      .eq('cliente_id', clienteId)
      .eq('servico_id', servicoId)
      .order('data_atendimento', { ascending: false })
      .limit(2));
    const ultima = (data ?? []).find((r) => r.agendamento_id !== semAgendamento);
    return ultima ? lerParametros(ultima.parametros) : [];
  },

  /** Produtos das evoluções mais recentes da clínica, um por nome (o mais novo). */
  async produtosRecentes(clinicaId: string): Promise<ProdutoRecente[]> {
    const data = await unwrap(supabase
      .from('evolucoes')
      .select('criado_em, produtos:evolucao_produtos ( produto, lote, validade, unidade, ordem )')
      .eq('clinica_id', clinicaId)
      .order('criado_em', { ascending: false })
      .limit(40));
    const vistos = new Map<string, ProdutoRecente>();
    for (const ev of data ?? []) {
      for (const p of ev.produtos ?? []) {
        const chave = p.produto.trim().toLowerCase();
        if (!vistos.has(chave)) {
          vistos.set(chave, { produto: p.produto, lote: p.lote ?? '', validade: p.validade ?? '', unidade: unidade(p.unidade) });
        }
      }
    }
    return [...vistos.values()];
  },

  async salvar(agendamentoId: string, form: Parameters<typeof paraSalvar>[1]): Promise<string> {
    const args = paraSalvar(agendamentoId, form);
    return unwrap(supabase.rpc('salvar_evolucao', {
      ...args,
      p_parametros: args.p_parametros as Json,
      p_produtos: args.p_produtos as Json,
      p_mapa: args.p_mapa as Json,
    }));
  },

  async adicionarAdendo(evolucaoId: string, texto: string): Promise<string> {
    return unwrap(supabase.rpc('adicionar_adendo_evolucao', { p_evolucao: evolucaoId, p_texto: texto.trim() }));
  },

  async minhas(): Promise<EvolucaoDaCliente[]> {
    const data = await unwrap(supabase.rpc('minhas_evolucoes', {}));
    return (data ?? []).map((r) => ({
      id: r.id,
      clinicaNome: r.clinica_nome ?? null,
      dataAtendimento: r.data_atendimento,
      profissionalNome: r.profissional_nome ?? null,
      servicoNome: r.servico_nome ?? null,
      procedimento: r.procedimento ?? null,
      areas: r.areas ?? [],
      intercorrencias: r.intercorrencias ?? null,
      orientacoes: r.orientacoes ?? null,
      produtos: (Array.isArray(r.produtos) ? r.produtos : []).map((p) => lerProduto(p as never)),
      adendos: (Array.isArray(r.adendos) ? r.adendos : []).map((a) => {
        const x = a as { texto?: string; criado_em?: string };
        return { texto: x.texto ?? '', criadoEm: x.criado_em ?? '' };
      }),
    }));
  },

  async buscarLote(clinicaId: string, lote: string): Promise<ResultadoLote[]> {
    const data = await unwrap(supabase.rpc('buscar_lote', { p_clinica: clinicaId, p_lote: lote.trim() }));
    return (data ?? []).map((r) => ({
      evolucaoId: r.evolucao_id,
      clienteId: r.cliente_id,
      clienteNome: r.cliente_nome ?? null,
      dataAtendimento: r.data_atendimento,
      profissionalNome: r.profissional_nome ?? null,
      produto: r.produto,
      lote: r.lote,
      validade: r.validade ?? null,
      quantidade: r.quantidade ?? null,
      unidade: r.unidade ?? null,
    }));
  },
};
