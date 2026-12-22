// Cupom da clínica (item 12.8): regras puras das telas. O banco confere tudo de
// novo (salvar_cupom_clinica, validar_cupom_clinica e aplicar_cupom_clinica);
// aqui ficam a situação do cupom, as abas, a validação do formulário, o texto
// do desconto, o link de divulgação e o código guardado do link /c/:slug?cupom=.
import type { TomStatus } from '@/utils/statusAgendamento';
import { apagarSessao, gravarSessao, lerSessao } from '@/lib/armazenamento';

export type TipoCupom = 'percentual' | 'reais';
export type SituacaoCupom = 'ativo' | 'agendado' | 'vencido' | 'esgotado' | 'inativo';
export type AbaCupons = 'ativos' | 'encerrados';

export const ABAS_CUPONS: readonly AbaCupons[] = ['ativos', 'encerrados'];
export const CODIGO_MIN = 3;
export const CODIGO_MAX = 20;
export const DESCRICAO_MAX = 200;
export const MAX_USOS = 100000;
export const MAX_POR_CLIENTE = 1000;
export const VALOR_REAIS_MAX = 99999.99;

export const TOM_SITUACAO_CUPOM: Record<SituacaoCupom, TomStatus> = {
  ativo: 'success',
  agendado: 'info',
  vencido: 'neutral',
  esgotado: 'warning',
  inativo: 'neutral',
};

export const lerTipoCupom = (v: unknown): TipoCupom => (v === 'reais' ? 'reais' : 'percentual');

/** Só letras e números, em maiúsculas, até 20 (o banco guarda assim). */
export function normalizarCodigo(v: string): string {
  return v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODIGO_MAX);
}

/** Datas em AAAA-MM-DD (dia de Brasília, como o hojeLocal). */
export function situacaoCupom(
  c: { ativo: boolean; inicio: string; fim: string | null; maxUsos: number | null },
  usos: number,
  hoje: string,
): SituacaoCupom {
  if (!c.ativo) return 'inativo';
  if (c.fim && c.fim < hoje) return 'vencido';
  if (c.maxUsos != null && usos >= c.maxUsos) return 'esgotado';
  if (c.inicio > hoje) return 'agendado';
  return 'ativo';
}

export const abaDoCupom = (s: SituacaoCupom): AbaCupons => (s === 'ativo' || s === 'agendado' ? 'ativos' : 'encerrados');

const fmtPct = (v: number) => `${String(Math.round(v * 100) / 100).replace('.', ',')}%`;
const fmtReais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** "10%" ou "R$ 20,00". */
export const textoDesconto = (tipo: TipoCupom, valor: number) => (tipo === 'percentual' ? fmtPct(valor) : fmtReais(valor));

/** Link da página da clínica que já leva o código para a reserva. */
export const linkDoCupom = (origem: string, slug: string, codigo: string) =>
  `${origem.replace(/\/$/, '')}/c/${encodeURIComponent(slug)}?cupom=${encodeURIComponent(codigo)}`;

/** Troca {chave} pelos valores (o texto vem das traduções). */
export function preencher(modelo: string, valores: Record<string, string>): string {
  return modelo.replace(/\{(\w+)\}/g, (m, k: string) => (k in valores ? valores[k] : m));
}

// ── Formulário ──────────────────────────────────────────────────────────────

export interface RascunhoCupom {
  codigo: string;
  descricao: string;
  tipo: TipoCupom;
  valor: number | null;
  inicio: string;
  fim: string;
  maxUsos: string;
  maxPorCliente: string;
  primeiraVisita: boolean;
  /** Onde vale: serviço avulso, pacote ou os dois. */
  valeAvulso: boolean;
  todosServicos: boolean;
  servicos: string[];
  valePacote: boolean;
  todosPacotes: boolean;
  pacotes: string[];
  clienteId: string | null;
}

export type ErrosCupom = Partial<
  Record<'codigo' | 'valor' | 'fim' | 'maxUsos' | 'maxPorCliente' | 'onde' | 'servicos' | 'pacotes' | 'descricao', string>
>;

const inteiro = (v: string) => (v.trim() === '' ? null : Number(v));

/** Devolve as chaves de tradução dos erros (vazio = pode salvar). */
export function validarCupom(r: RascunhoCupom): ErrosCupom {
  const e: ErrosCupom = {};
  const codigo = normalizarCodigo(r.codigo);
  if (codigo.length < CODIGO_MIN) e.codigo = 'cupomClinica.erro.codigo';
  const v = r.valor ?? 0;
  if (!(v >= 0.01) || (r.tipo === 'percentual' ? v > 100 : v > VALOR_REAIS_MAX)) {
    e.valor = r.tipo === 'percentual' ? 'cupomClinica.erro.valorPct' : 'cupomClinica.erro.valorReais';
  }
  if (r.fim && r.inicio && r.fim < r.inicio) e.fim = 'cupomClinica.erro.fim';
  const mu = inteiro(r.maxUsos);
  if (mu != null && (!Number.isInteger(mu) || mu < 1 || mu > MAX_USOS)) e.maxUsos = 'cupomClinica.erro.maxUsos';
  const mc = inteiro(r.maxPorCliente);
  if (mc != null && (!Number.isInteger(mc) || mc < 1 || mc > MAX_POR_CLIENTE)) e.maxPorCliente = 'cupomClinica.erro.maxPorCliente';
  if (!r.valeAvulso && !r.valePacote) e.onde = 'cupomClinica.erro.onde';
  if (r.valeAvulso && !r.todosServicos && r.servicos.length === 0) e.servicos = 'cupomClinica.erro.servicos';
  if (r.valePacote && !r.todosPacotes && r.pacotes.length === 0) e.pacotes = 'cupomClinica.erro.pacotes';
  if (r.descricao.length > DESCRICAO_MAX) e.descricao = 'cupomClinica.erro.descricao';
  return e;
}

/** Os argumentos de salvar_cupom_clinica (sem clínica, id e ativo). */
export function argumentosDoRascunho(r: RascunhoCupom) {
  return {
    p_codigo: normalizarCodigo(r.codigo),
    p_tipo: r.tipo,
    p_valor: Math.round((r.valor ?? 0) * 100) / 100,
    p_inicio: r.inicio,
    p_fim: r.fim || undefined,
    p_max_usos: inteiro(r.maxUsos) ?? undefined,
    // Vazio = sem limite por cliente (o banco aceita nulo; o padrão do campo é 1).
    p_max_por_cliente: (inteiro(r.maxPorCliente) ?? null) as number | undefined,
    p_primeira_visita: r.primeiraVisita,
    p_servicos: r.valeAvulso && !r.todosServicos ? r.servicos : undefined,
    p_vale_avulso: r.valeAvulso,
    p_vale_pacote: r.valePacote,
    p_pacotes: r.valePacote && !r.todosPacotes ? r.pacotes : undefined,
    p_cliente: r.clienteId ?? undefined,
    p_descricao: r.descricao.trim() || undefined,
  };
}

// ── Controle de usos ────────────────────────────────────────────────────────

/** Usos ativos por lugar (serviço avulso ou pacote), devolvidos e quanto resta do limite. */
export function contagemUsos(
  usos: { pacoteContratadoId: string | null; devolvidoMotivo: string | null }[],
  maxUsos: number | null,
) {
  const ativos = usos.filter((u) => !u.devolvidoMotivo);
  const pacote = ativos.filter((u) => u.pacoteContratadoId).length;
  return {
    ativos: ativos.length,
    avulso: ativos.length - pacote,
    pacote,
    devolvidos: usos.length - ativos.length,
    restam: maxUsos != null ? Math.max(0, maxUsos - ativos.length) : null,
  };
}

// ── Aplicar no agendamento ──────────────────────────────────────────────────

/** O que validar/aplicar devolvem quando o cupom vale. */
export interface ResultadoCupom {
  codigo: string;
  tipo: TipoCupom;
  valor: number;
  valorOriginal: number;
  desconto: number;
  total: number;
}

const MOTIVOS = new Set([
  'nao_encontrado',
  'inativo',
  'ainda_nao_vale',
  'vencido',
  'esgotado',
  'ja_usado',
  'so_primeira_visita',
  'outro_servico',
  'agendamento_invalido',
  'agendamento_pago',
  'outro_desconto',
  'cobranca_pendente',
  'em_link',
  'so_pacote',
  'so_avulso',
  'outro_pacote',
  'pacote_invalido',
]);

/** Chave de tradução do motivo que o banco devolve na prévia. */
export const chaveMotivo = (m: unknown) =>
  `cupomClinica.motivo.${typeof m === 'string' && MOTIVOS.has(m) ? m : 'nao_encontrado'}`;

/** Lê o jsonb de validar/aplicar: o resultado ou o motivo. */
export function lerResultado(v: unknown): { ok: true; cupom: ResultadoCupom } | { ok: false; motivo: string } {
  const j = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  if (j.ok !== true) return { ok: false, motivo: typeof j.motivo === 'string' ? j.motivo : 'nao_encontrado' };
  const n = (x: unknown) => Math.round(Number(x ?? 0) * 100) / 100;
  return {
    ok: true,
    cupom: {
      codigo: String(j.codigo ?? ''),
      tipo: lerTipoCupom(j.tipo),
      valor: n(j.valor),
      valorOriginal: n(j.valor_original),
      desconto: n(j.desconto),
      total: n(j.total),
    },
  };
}

// ── Código do link /c/:slug?cupom= ──────────────────────────────────────────

const chaveLink = (slug: string) => `lembre:cupom:${slug}`;

export function guardarCupomDoLink(slug: string, codigo: string) {
  const c = normalizarCodigo(codigo);
  if (c.length >= CODIGO_MIN) gravarSessao(chaveLink(slug), c);
}
export const lerCupomDoLink = (slug: string | null | undefined) => (slug ? lerSessao(chaveLink(slug)) : null);
export const esquecerCupomDoLink = (slug: string | null | undefined) => {
  if (slug) apagarSessao(chaveLink(slug));
};
