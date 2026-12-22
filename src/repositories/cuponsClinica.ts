// Cupom da clínica (item 12.8). Quem tem Financeiro lê os cupons pela RLS e
// escreve só pelas funções do banco. A cliente e quem tem Caixa validam,
// aplicam e tiram o cupom de um agendamento pelas funções; a cliente lê os
// próprios usos (para a tela mostrar o cupom aplicado). Na confirmação, a
// prévia confere o código pelo serviço ou pelo pacote, antes de existir o
// agendamento ou o contrato; o cupom do pacote vai para o contrato novo.
import type { QueryData } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';
import {
  argumentosDoRascunho,
  lerResultado,
  lerTipoCupom,
  type RascunhoCupom,
  type ResultadoCupom,
  type TipoCupom,
} from '@/features/cuponsClinica/cupons';

const CAMPOS = `
  id, clinica_id, codigo, descricao, tipo, valor, inicio, fim, max_usos, max_por_cliente,
  primeira_visita, servicos_ids, vale_avulso, vale_pacote, pacotes_ids, cliente_id, ativo, criado_em,
  cliente:perfis!cupons_clinica_cliente_id_fkey ( nome_completo ),
  criador:perfis!cupons_clinica_criado_por_fkey ( nome_completo )
`;

const USOS = `
  id, criado_em, desconto, valor_original, devolvido_em, devolvido_motivo,
  cliente:perfis!cupons_clinica_usos_cliente_id_fkey ( nome_completo ),
  agendamento:agendamentos!cupons_clinica_usos_agendamento_id_fkey ( id, data_hora, status, pago, servico:servicos ( nome ) ),
  pacote:pacotes_contratados!cupons_clinica_usos_pacote_contratado_id_fkey ( id, status, pago, criado_em, template:pacotes_templates ( titulo ) )
`;

const _cupons = () => supabase.from('cupons_clinica').select(CAMPOS);
const _usos = () => supabase.from('cupons_clinica_usos').select(USOS);
const _usosRelatorio = () => supabase.from('cupons_clinica_usos').select(`codigo, cliente_id, ${USOS}` as const);
type LinhaCupom = QueryData<ReturnType<typeof _cupons>>[number];
type LinhaUso = QueryData<ReturnType<typeof _usos>>[number];

export interface Cupom {
  id: string;
  clinicaId: string;
  codigo: string;
  descricao: string | null;
  tipo: TipoCupom;
  valor: number;
  inicio: string;
  fim: string | null;
  maxUsos: number | null;
  maxPorCliente: number | null;
  primeiraVisita: boolean;
  servicosIds: string[] | null;
  valeAvulso: boolean;
  valePacote: boolean;
  /** Nulo = todos os pacotes (quando valePacote). */
  pacotesIds: string[] | null;
  clienteId: string | null;
  clienteNome: string | null;
  criadoPorNome: string | null;
  ativo: boolean;
  criadoEm: string;
  /** Do cupons_clinica_resumo: usos ativos, desconto dado e faturado. */
  usos: number;
  descontoDado: number;
  faturado: number;
}

export interface UsoCupom {
  id: string;
  criadoEm: string;
  clienteNome: string;
  agendamentoId: string | null;
  /** Uso num pacote: o contrato (agendamentoId fica nulo). */
  pacoteContratadoId: string | null;
  dataHora: string | null;
  servicoNome: string;
  status: string | null;
  pago: boolean;
  valorOriginal: number;
  desconto: number;
  devolvidoEm: string | null;
  devolvidoMotivo: 'cancelado' | 'removido' | null;
}

/** Uso no relatório de cupons: com o código e quem usou. */
export interface UsoNoRelatorio extends UsoCupom {
  codigo: string;
  clienteId: string;
}

/** Cupom que está no agendamento (o uso ativo). */
export interface CupomNoAgendamento {
  codigo: string;
  valorOriginal: number;
  desconto: number;
  total: number;
}

type Resumo = { usos: number; desconto: number; faturado: number };
const SEM_USO: Resumo = { usos: 0, desconto: 0, faturado: 0 };
const dia = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : null);
const centavos = (v: number) => Math.round(v * 100) / 100;

const cupom = (r: LinhaCupom, s: Resumo): Cupom => ({
  id: r.id,
  clinicaId: r.clinica_id,
  codigo: r.codigo,
  descricao: r.descricao,
  tipo: lerTipoCupom(r.tipo),
  valor: Number(r.valor),
  inicio: dia(r.inicio) ?? '',
  fim: dia(r.fim),
  maxUsos: r.max_usos,
  maxPorCliente: r.max_por_cliente,
  primeiraVisita: r.primeira_visita,
  servicosIds: r.servicos_ids,
  valeAvulso: r.vale_avulso,
  valePacote: r.vale_pacote,
  pacotesIds: r.pacotes_ids,
  clienteId: r.cliente_id,
  clienteNome: r.cliente?.nome_completo ?? null,
  criadoPorNome: r.criador?.nome_completo ?? null,
  ativo: r.ativo,
  criadoEm: r.criado_em,
  usos: s.usos,
  descontoDado: s.desconto,
  faturado: s.faturado,
});

const uso = (r: LinhaUso): UsoCupom => ({
  id: r.id,
  criadoEm: r.criado_em,
  clienteNome: r.cliente?.nome_completo ?? '',
  agendamentoId: r.agendamento?.id ?? null,
  pacoteContratadoId: r.pacote?.id ?? null,
  // No pacote, a data é a da compra e o nome é o do pacote.
  dataHora: r.agendamento?.data_hora ?? r.pacote?.criado_em ?? null,
  servicoNome: r.agendamento?.servico?.nome ?? r.pacote?.template?.titulo ?? '',
  status: r.agendamento?.status ?? r.pacote?.status ?? null,
  pago: !!(r.agendamento?.pago ?? r.pacote?.pago),
  valorOriginal: Number(r.valor_original),
  desconto: Number(r.desconto),
  devolvidoEm: r.devolvido_em,
  devolvidoMotivo: r.devolvido_motivo === 'cancelado' || r.devolvido_motivo === 'removido' ? r.devolvido_motivo : null,
});

async function resumos(clinicaId: string): Promise<Map<string, Resumo>> {
  const data = await unwrap(supabase.rpc('cupons_clinica_resumo', { p_clinica: clinicaId }));
  return new Map(
    (data ?? []).map((r) => [r.cupom_id, { usos: Number(r.usos), desconto: Number(r.desconto), faturado: Number(r.faturado) }]),
  );
}

export const cuponsClinicaRepo = {
  async listar(clinicaId: string): Promise<Cupom[]> {
    const [data, rs] = await Promise.all([
      unwrap(_cupons().eq('clinica_id', clinicaId).order('criado_em', { ascending: false }).limit(500)),
      resumos(clinicaId),
    ]);
    return (data ?? []).map((r) => cupom(r, rs.get(r.id) ?? SEM_USO));
  },

  async obter(id: string): Promise<Cupom | null> {
    const data = await unwrap(_cupons().eq('id', id).maybeSingle());
    if (!data) return null;
    const rs = await resumos(data.clinica_id);
    return cupom(data, rs.get(data.id) ?? SEM_USO);
  },

  async usos(cupomId: string): Promise<UsoCupom[]> {
    const data = await unwrap(_usos().eq('cupom_id', cupomId).order('criado_em', { ascending: false }).limit(500));
    return (data ?? []).map(uso);
  },

  /** Relatório: os usos de todos os cupons da clínica feitos no período. */
  async usosNoPeriodo(clinicaId: string, inicio: Date, fim: Date): Promise<UsoNoRelatorio[]> {
    const data = await unwrap(
      _usosRelatorio()
        .eq('clinica_id', clinicaId)
        .gte('criado_em', inicio.toISOString())
        .lte('criado_em', fim.toISOString())
        .order('criado_em', { ascending: false })
        .limit(5000),
    );
    return (data ?? []).map((r) => ({ ...uso(r), codigo: r.codigo, clienteId: r.cliente_id }));
  },

  /** Cria (sem id) ou edita. Devolve o id. */
  async salvar(clinicaId: string, id: string | null, r: RascunhoCupom, ativo = true): Promise<string> {
    const novo = await unwrap(
      supabase.rpc('salvar_cupom_clinica', { p_clinica: clinicaId, p_id: id ?? undefined, p_ativo: ativo, ...argumentosDoRascunho(r) }),
    );
    return String(novo ?? id ?? '');
  },

  /** Liga ou desliga sem mudar o resto. */
  async definirAtivo(c: Cupom, ativo: boolean): Promise<void> {
    await unwrap(
      supabase.rpc('salvar_cupom_clinica', {
        p_clinica: c.clinicaId,
        p_id: c.id,
        p_codigo: c.codigo,
        p_tipo: c.tipo,
        p_valor: c.valor,
        p_inicio: c.inicio,
        p_fim: c.fim ?? undefined,
        p_max_usos: c.maxUsos ?? undefined,
        p_max_por_cliente: c.maxPorCliente as number | undefined,
        p_primeira_visita: c.primeiraVisita,
        p_servicos: c.servicosIds ?? undefined,
        p_cliente: c.clienteId ?? undefined,
        p_descricao: c.descricao ?? undefined,
        p_ativo: ativo,
        p_vale_avulso: c.valeAvulso,
        p_vale_pacote: c.valePacote,
        p_pacotes: c.pacotesIds ?? undefined,
      }),
    );
  },

  async excluir(id: string): Promise<void> {
    await unwrap(supabase.rpc('excluir_cupom_clinica', { p_id: id }));
  },

  // ── Na confirmação (antes de agendar ou contratar) ─────────────────────

  /** Prévia pelo serviço avulso ou pelo pacote (modelo), sem gravar. */
  async previa(clinicaId: string, codigo: string, alvo: { servicoId: string } | { pacoteId: string }) {
    const data = await unwrap(
      supabase.rpc('previa_cupom_clinica', {
        p_clinica: clinicaId,
        p_codigo: codigo,
        ...('servicoId' in alvo ? { p_servico: alvo.servicoId } : { p_pacote: alvo.pacoteId }),
      }),
    );
    return lerResultado(data);
  },

  /** Aplica no contrato novo do pacote; o erro (com o motivo em texto) vem do banco. */
  async aplicarNoPacote(contratoId: string, codigo: string): Promise<ResultadoCupom> {
    const data = await unwrap(supabase.rpc('aplicar_cupom_pacote', { p_contrato: contratoId, p_codigo: codigo }));
    const r = lerResultado(data);
    if (!r.ok) throw new Error(r.motivo);
    return r.cupom;
  },

  // ── No agendamento ─────────────────────────────────────────────────────

  /** Prévia sem gravar: o resultado ou o motivo (chave em chaveMotivo). */
  async validar(agendamentoId: string, codigo: string) {
    const data = await unwrap(supabase.rpc('validar_cupom_clinica', { p_agendamento: agendamentoId, p_codigo: codigo }));
    return lerResultado(data);
  },

  /** Aplica; o erro (com o motivo em texto) vem do banco. */
  async aplicar(agendamentoId: string, codigo: string): Promise<ResultadoCupom> {
    const data = await unwrap(supabase.rpc('aplicar_cupom_clinica', { p_agendamento: agendamentoId, p_codigo: codigo }));
    const r = lerResultado(data);
    if (!r.ok) throw new Error(r.motivo);
    return r.cupom;
  },

  async remover(agendamentoId: string): Promise<void> {
    await unwrap(supabase.rpc('remover_cupom_clinica', { p_agendamento: agendamentoId }));
  },

  async doAgendamento(agendamentoId: string): Promise<CupomNoAgendamento | null> {
    const data = await unwrap(
      supabase
        .from('cupons_clinica_usos')
        .select('codigo, valor_original, desconto')
        .eq('agendamento_id', agendamentoId)
        .is('devolvido_em', null)
        .maybeSingle(),
    );
    if (!data) return null;
    const valorOriginal = Number(data.valor_original);
    const desconto = Number(data.desconto);
    return { codigo: data.codigo, valorOriginal, desconto, total: centavos(valorOriginal - desconto) };
  },
};
