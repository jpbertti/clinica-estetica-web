// Política de faltas (item 13.2): regras puras das telas da clínica. O banco
// decide (sinal, bloqueio, taxa); aqui só a leitura do que ele devolve, a
// conferência do formulário antes de salvar e o que a tela mostra.

export type TipoTaxa = 'percentual' | 'fixo';
export type TipoOcorrencia = 'falta' | 'cancelamento_tardio';
export type StatusTaxa = 'quitada' | 'pendente' | 'paga' | 'dispensada';
export type FormaTaxa = 'dinheiro' | 'pix' | 'cartao_credito' | 'cartao_debito' | 'transferencia';

export const FORMAS_TAXA: FormaTaxa[] = ['dinheiro', 'pix', 'cartao_credito', 'cartao_debito', 'transferencia'];

export interface PoliticaFaltas {
  sinalAtivo: boolean;
  sinalFaltas: number;
  bloqueioAtivo: boolean;
  bloqueioFaltas: number;
  taxaAtiva: boolean;
  taxaTipo: TipoTaxa;
  taxaValor: number;
  taxaNaFalta: boolean;
}

/** O que vale enquanto a clínica não salvou a política (igual aos padrões do banco). */
export const POLITICA_PADRAO: PoliticaFaltas = {
  sinalAtivo: false,
  sinalFaltas: 2,
  bloqueioAtivo: false,
  bloqueioFaltas: 3,
  taxaAtiva: false,
  taxaTipo: 'percentual',
  taxaValor: 30,
  taxaNaFalta: false,
};

export interface SituacaoFaltas {
  faltas: number;
  cancelamentosTardios: number;
  liberadaEm: string | null;
  liberacaoVigente: boolean;
  exigeSinal: boolean;
  bloqueada: boolean;
  taxaPendente: number;
  /** % do sinal que a reserva pede (o da clínica, ou 50). */
  pctSinal: number;
}

export const SITUACAO_VAZIA: SituacaoFaltas = {
  faltas: 0,
  cancelamentosTardios: 0,
  liberadaEm: null,
  liberacaoVigente: false,
  exigeSinal: false,
  bloqueada: false,
  taxaPendente: 0,
  pctSinal: 50,
};

export interface OcorrenciaFalta {
  id: string;
  agendamentoId: string;
  tipo: TipoOcorrencia;
  dataHora: string;
  servicoNome: string | null;
  taxaValor: number | null;
  taxaAbatida: number;
  devolver: number;
  /** O agendamento ainda está marcado para devolver o que a cliente pagou. */
  reembolsoPendente: boolean;
  taxaStatus: StatusTaxa | null;
  taxaForma: string | null;
  taxaMotivo: string | null;
  cobrancaAvulsaId: string | null;
  desconsideradaEm: string | null;
  desconsideradaMotivo: string | null;
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Lê o jsonb de faltas_da_cliente (o que faltar vira zero ou falso). */
export function lerSituacao(j: unknown): SituacaoFaltas {
  if (!j || typeof j !== 'object') return SITUACAO_VAZIA;
  const o = j as Record<string, unknown>;
  return {
    faltas: num(o.faltas),
    cancelamentosTardios: num(o.cancelamentos_tardios),
    liberadaEm: typeof o.liberada_em === 'string' ? o.liberada_em : null,
    liberacaoVigente: o.liberacao_vigente === true,
    exigeSinal: o.exige_sinal === true,
    bloqueada: o.bloqueada === true,
    taxaPendente: num(o.taxa_pendente),
    pctSinal: o.pct_sinal == null ? 50 : num(o.pct_sinal),
  };
}

export type ErroPolitica =
  | 'faltas.erro.sinalFaltas'
  | 'faltas.erro.bloqueioFaltas'
  | 'faltas.erro.bloqueioDepoisDoSinal'
  | 'faltas.erro.taxaPercentual'
  | 'faltas.erro.taxaFixa';

const inteiroEntre = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;

/** Confere o formulário antes de salvar; devolve a chave do primeiro erro. */
export function validarPolitica(p: PoliticaFaltas): ErroPolitica | null {
  if (!inteiroEntre(p.sinalFaltas, 1, 10)) return 'faltas.erro.sinalFaltas';
  if (!inteiroEntre(p.bloqueioFaltas, 1, 10)) return 'faltas.erro.bloqueioFaltas';
  // Com as duas regras ligadas, o sinal vem antes do bloqueio.
  if (p.sinalAtivo && p.bloqueioAtivo && p.bloqueioFaltas <= p.sinalFaltas) return 'faltas.erro.bloqueioDepoisDoSinal';
  if (p.taxaTipo === 'percentual' && !(p.taxaValor > 0 && p.taxaValor <= 100)) return 'faltas.erro.taxaPercentual';
  if (p.taxaTipo === 'fixo' && !(p.taxaValor > 0 && p.taxaValor <= 10000)) return 'faltas.erro.taxaFixa';
  return null;
}

/** Quanto falta pagar da taxa (já sem o que a cliente tinha pago antes). */
export const taxaEmAberto = (o: Pick<OcorrenciaFalta, 'taxaValor' | 'taxaAbatida'>) =>
  Math.max(0, Math.round(((o.taxaValor ?? 0) - o.taxaAbatida) * 100) / 100);

/**
 * O que a equipe pode fazer com a taxa: pendente sem link recebe no caixa,
 * manda por link ou dispensa; quitada com o que a cliente pagou ainda pode ser
 * dispensada (volta para "a devolver"); num link aberto, só espera o pagamento.
 */
export function acoesDaTaxa(o: Pick<OcorrenciaFalta, 'taxaStatus' | 'cobrancaAvulsaId'>) {
  const pendente = o.taxaStatus === 'pendente';
  const semLink = o.cobrancaAvulsaId == null;
  return {
    receber: pendente && semLink,
    link: pendente && semLink,
    dispensar: (pendente || o.taxaStatus === 'quitada') && semLink,
    aguardandoLink: pendente && !semLink,
  };
}

/** Só a falta (não o cancelamento) pode ser desconsiderada, uma vez. */
export const podeDesconsiderar = (o: Pick<OcorrenciaFalta, 'tipo' | 'desconsideradaEm'>) =>
  o.tipo === 'falta' && o.desconsideradaEm == null;

export const MOTIVO_MIN = 3;
export const MOTIVO_MAX = 300;
/** Desconsiderar pede o motivo; dispensar a taxa aceita sem. */
export const motivoValido = (m: string, obrigatorio = true) => {
  const n = m.trim().length;
  return n <= MOTIVO_MAX && (n >= MOTIVO_MIN || (!obrigatorio && n === 0));
};

/** Pedaços da linha de resumo da ficha ("2 faltas · 1 cancelamento fora do prazo"). */
export type PedacoResumo =
  | { chave: 'faltas.resumo.faltaUma' | 'faltas.resumo.faltaN'; n: number }
  | { chave: 'faltas.resumo.tardioUm' | 'faltas.resumo.tardioN'; n: number };

export function pedacosResumo(s: Pick<SituacaoFaltas, 'faltas' | 'cancelamentosTardios'>): PedacoResumo[] {
  const p: PedacoResumo[] = [];
  if (s.faltas > 0) p.push({ chave: s.faltas === 1 ? 'faltas.resumo.faltaUma' : 'faltas.resumo.faltaN', n: s.faltas });
  if (s.cancelamentosTardios > 0)
    p.push({ chave: s.cancelamentosTardios === 1 ? 'faltas.resumo.tardioUm' : 'faltas.resumo.tardioN', n: s.cancelamentosTardios });
  return p;
}

/** O resumo só aparece quando há algo a dizer. */
export const temAlgoParaMostrar = (s: SituacaoFaltas) =>
  s.faltas > 0 || s.cancelamentosTardios > 0 || s.taxaPendente > 0 || s.bloqueada || s.exigeSinal;

/** Nome do item do link de pagamento. */
export const nomeItemTaxa = (tipo: TipoOcorrencia) => (tipo === 'falta' ? 'faltas.itemLinkFalta' : 'faltas.itemLinkCancelamento');
