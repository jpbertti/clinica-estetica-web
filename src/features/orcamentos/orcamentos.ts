// Orçamento e plano de tratamento (item 11.2). Regras puras das telas: as
// contas da prévia (o banco recalcula e é quem vale), as abas da lista, a
// validação do formulário, o texto do lembrete no WhatsApp e a leitura do
// orçamento aberto pelo link. A escrita é só pelas funções do banco
// (migrations 20261231000000_orcamentos.sql e 20270101000000).
import type { TomStatus } from '@/utils/statusAgendamento';

export type StatusOrcamento =
  | 'rascunho'
  | 'enviado'
  | 'aguardando_pagamento'
  | 'aprovado'
  | 'recusado'
  | 'vencido'
  | 'cancelado';

export type TipoItem = 'servico' | 'pacote' | 'produto';
export type DescontoTipo = 'valor' | 'percentual';
export type EscolhaPagamento = 'online' | 'clinica';

export const STATUS: readonly StatusOrcamento[] = [
  'rascunho',
  'enviado',
  'aguardando_pagamento',
  'aprovado',
  'recusado',
  'vencido',
  'cancelado',
];

export const lerStatus = (s: string | null | undefined): StatusOrcamento =>
  (STATUS as readonly string[]).includes(s ?? '') ? (s as StatusOrcamento) : 'rascunho';

export const TOM_STATUS: Record<StatusOrcamento, TomStatus> = {
  rascunho: 'neutral',
  enviado: 'info',
  aguardando_pagamento: 'warning',
  aprovado: 'success',
  recusado: 'error',
  vencido: 'neutral',
  cancelado: 'neutral',
};

/** Abas da lista: em aberto, aprovados, recusados e encerrados (vencidos e cancelados). */
export type AbaOrcamentos = 'abertos' | 'aprovados' | 'recusados' | 'encerrados';
export const ABAS: readonly AbaOrcamentos[] = ['abertos', 'aprovados', 'recusados', 'encerrados'];

export function abaDoStatus(s: StatusOrcamento): AbaOrcamentos {
  if (s === 'aprovado') return 'aprovados';
  if (s === 'recusado') return 'recusados';
  if (s === 'vencido' || s === 'cancelado') return 'encerrados';
  return 'abertos';
}

/** Até quantas unidades cada tipo aceita (o banco confere o mesmo). */
export const QUANTIDADE_MAX: Record<TipoItem, number> = { servico: 20, pacote: 10, produto: 99 };
export const ITENS_MAX = 30;
export const VALIDADE_PADRAO_DIAS = 15;
export const VALIDADE_MAX_DIAS = 180;
export const TEXTO_MAX = 2000;
export const MOTIVO_MAX = 500;
export const VALOR_MAX = 99999.99;

const centavos = (v: number) => Math.round(v * 100) / 100;

/** Item no formulário (o banco congela nome, preço e serviços ao salvar). */
export interface ItemRascunho {
  /** Chave local da linha. */
  chave: string;
  tipo: TipoItem;
  refId: string;
  nome: string;
  quantidade: number;
  valorUnitario: number;
  /** Sessões por unidade (pacote: as do pacote; serviço: 1). */
  sessoesPorUnidade?: number;
}

export interface Totais {
  subtotal: number;
  desconto: number;
  total: number;
}

/** Mesma conta do salvar_orcamento: subtotal, desconto em R$ ou % e total. */
export function calcularTotais(
  itens: Pick<ItemRascunho, 'quantidade' | 'valorUnitario'>[],
  descontoTipo: DescontoTipo | null,
  descontoValor: number | null,
): Totais {
  const subtotal = centavos(itens.reduce((s, i) => s + centavos(i.quantidade * i.valorUnitario), 0));
  const v = Math.max(0, descontoValor ?? 0);
  const desconto =
    descontoTipo === 'percentual'
      ? centavos((subtotal * Math.min(v, 100)) / 100)
      : descontoTipo === 'valor'
        ? centavos(Math.min(v, subtotal))
        : 0;
  return { subtotal, desconto, total: centavos(subtotal - desconto) };
}

export const valorSinal = (total: number, pct: number | null | undefined) =>
  pct ? centavos((total * pct) / 100) : null;

/** Dias de hoje até a validade (AAAA-MM-DD); negativo = vencido. */
export function diasParaVencer(validade: string, hoje: string): number {
  const d = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return Math.round((d(validade) - d(hoje)) / 86_400_000);
}

export function somarDias(dia: string, n: number): string {
  const d = new Date(Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10)) + n));
  return d.toISOString().slice(0, 10);
}

export interface Rascunho {
  clienteId: string | null;
  itens: ItemRascunho[];
  descontoTipo: DescontoTipo | null;
  descontoValor: number | null;
  validade: string;
  sinalPercentual: number | null;
  observacoes: string;
  notaInterna: string;
}

export type ErrosRascunho = Partial<Record<'cliente' | 'itens' | 'desconto' | 'validade' | 'sinal' | 'textos', string>>;

/** Erros do formulário (chaves de texto). Vazio = pode salvar. */
export function validarRascunho(r: Rascunho, hoje: string): ErrosRascunho {
  const e: ErrosRascunho = {};
  if (!r.clienteId) e.cliente = 'orcamento.erroCliente';
  if (r.itens.length === 0 || r.itens.length > ITENS_MAX) e.itens = 'orcamento.erroItens';
  else if (
    r.itens.some(
      (i) =>
        !Number.isInteger(i.quantidade) ||
        i.quantidade < 1 ||
        i.quantidade > QUANTIDADE_MAX[i.tipo] ||
        !(i.valorUnitario >= 0) ||
        i.valorUnitario > VALOR_MAX,
    )
  )
    e.itens = 'orcamento.erroItem';
  else if (sessoesPorServico(r.itens).some((s) => s.sessoes > 20)) e.itens = 'orcamento.erroSessoes';
  const { subtotal } = calcularTotais(r.itens, null, 0);
  if (r.descontoTipo === 'percentual' && (r.descontoValor ?? 0) > 100) e.desconto = 'orcamento.erroDesconto';
  if (r.descontoTipo === 'valor' && (r.descontoValor ?? 0) > subtotal) e.desconto = 'orcamento.erroDesconto';
  const dias = /^\d{4}-\d{2}-\d{2}$/.test(r.validade) ? diasParaVencer(r.validade, hoje) : -1;
  if (dias < 0 || dias > VALIDADE_MAX_DIAS) e.validade = 'orcamento.erroValidade';
  if (r.sinalPercentual != null && (!Number.isInteger(r.sinalPercentual) || r.sinalPercentual < 1 || r.sinalPercentual > 100))
    e.sinal = 'orcamento.erroSinal';
  if (r.observacoes.length > TEXTO_MAX || r.notaInterna.length > TEXTO_MAX) e.textos = 'orcamento.erroTextos';
  return e;
}

/** Sessões de cada serviço no plano (o banco limita a 20 por serviço). Só os serviços avulsos: os pacotes o banco abre. */
export function sessoesPorServico(itens: ItemRascunho[]): { refId: string; sessoes: number }[] {
  const m = new Map<string, number>();
  for (const i of itens) if (i.tipo === 'servico') m.set(i.refId, (m.get(i.refId) ?? 0) + i.quantidade);
  return [...m].map(([refId, sessoes]) => ({ refId, sessoes }));
}

/** Lista de itens no formato do salvar_orcamento. */
export const paraSalvar = (itens: ItemRascunho[]) =>
  itens.map((i) => ({ tipo: i.tipo, id: i.refId, quantidade: i.quantidade, valor_unitario: centavos(i.valorUnitario) }));

/** Link que a cliente abre (sem login). */
export const linkOrcamento = (origem: string, token: string) => `${origem.replace(/\/+$/, '')}/orcamento/${token}`;

export const primeiroNome = (nome: string | null | undefined) => (nome ?? '').trim().split(/\s+/)[0] ?? '';

/** Texto pronto do envio e do lembrete no WhatsApp. */
export function mensagemWhatsApp(
  modelo: string,
  v: { cliente: string | null | undefined; clinica: string; validade: string; link: string; total: string },
): string {
  return modelo
    .replace(/\{cliente\}/g, primeiroNome(v.cliente))
    .replace(/\{clinica\}/g, v.clinica)
    .replace(/\{validade\}/g, v.validade)
    .replace(/\{total\}/g, v.total)
    .replace(/\{link\}/g, v.link);
}

/** Produto do orçamento: todo pago online, pago em parte ou nada pago (o que falta na entrega). */
export function pagamentoDoItem(i: { valorFinal: number; valorPagoOnline: number }) {
  const pago = Math.min(Math.max(i.valorPagoOnline, 0), i.valorFinal);
  return { pago, falta: centavos(i.valorFinal - pago), todoOnline: i.valorFinal > 0 && pago >= i.valorFinal };
}

/** Título da lista: "Procedimentos", "Produtos" ou "Procedimentos e produtos", pelo que houver. */
export function tituloItens(itens: { tipo: TipoItem }[]): string {
  const produtos = itens.some((i) => i.tipo === 'produto');
  const procedimentos = itens.some((i) => i.tipo !== 'produto');
  if (produtos && procedimentos) return 'orcamento.itensAmbos';
  return produtos ? 'orcamento.itensProdutos' : 'orcamento.itens';
}

/** Dá para responder (aprovar ou recusar) pelo link? */
export const podeResponder = (s: StatusOrcamento) => s === 'enviado';

/**
 * Escolha de pagamento que a aprovação manda: com a clínica recebendo online,
 * a da cliente (obrigatória com sinal; sem sinal, o padrão é na clínica). Sem
 * pagamento online, na clínica quando há sinal e nenhuma quando não há.
 */
export function escolhaNaAprovacao(
  orc: Pick<OrcamentoPublico, 'sinalPercentual' | 'pagamentoOnline'>,
  escolha: EscolhaPagamento | null,
): EscolhaPagamento | null | 'falta' {
  const temSinal = orc.sinalPercentual != null;
  if (!orc.pagamentoOnline) return temSinal ? 'clinica' : null;
  if (escolha) return escolha;
  return temSinal ? 'falta' : 'clinica';
}

/** Ações da equipe em cada situação. */
export function acoesDoStatus(s: StatusOrcamento, vencido: boolean) {
  return {
    editar: s === 'rascunho',
    enviar: s === 'rascunho' || (s === 'enviado' && !vencido),
    lembrar: s === 'enviado' && !vencido,
    copiarLink: s !== 'rascunho' && s !== 'cancelado',
    duplicar: true,
    cancelar: s === 'rascunho' || s === 'enviado' || s === 'aguardando_pagamento',
  };
}

// ── O orçamento aberto pelo link (orcamento_por_token) ─────────────────────

export interface ItemPublico {
  tipo: TipoItem;
  nome: string;
  quantidade: number;
  valorUnitario: number;
  valorBruto: number;
  servicos: { nome: string; sessoes: number }[];
}

export interface OrcamentoPublico {
  id: string;
  status: StatusOrcamento;
  clinica: { nome: string; slug: string | null; logo: string | null };
  clientePrimeiroNome: string;
  profissional: string | null;
  validade: string;
  enviadoEm: string | null;
  respondidoEm: string | null;
  subtotal: number;
  descontoTipo: DescontoTipo | null;
  descontoValor: number;
  total: number;
  sinalPercentual: number | null;
  valorSinal: number | null;
  observacoes: string | null;
  pagamentoEscolha: EscolhaPagamento | null;
  /** A clínica recebe online agora. */
  pagamentoOnline: boolean;
  /** Quanto já entrou online. */
  valorPagoOnline: number;
  /** Quem abriu o link é a cliente do orçamento, logada. */
  souACliente: boolean;
  itens: ItemPublico[];
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const num = (v: unknown): number => (typeof v === 'number' ? v : typeof v === 'string' && v !== '' ? Number(v) : 0);
const numOuNulo = (v: unknown): number | null => (v == null || v === '' ? null : num(v));
const tipoItem = (v: unknown): TipoItem => (v === 'pacote' || v === 'produto' ? v : 'servico');

export function lerOrcamentoPublico(json: unknown): OrcamentoPublico | null {
  const o = obj(json);
  if (typeof o.id !== 'string') return null;
  const c = obj(o.clinica);
  const desc = o.desconto_tipo === 'valor' || o.desconto_tipo === 'percentual' ? o.desconto_tipo : null;
  const pag = o.pagamento_escolha === 'online' || o.pagamento_escolha === 'clinica' ? o.pagamento_escolha : null;
  return {
    id: o.id,
    status: lerStatus(texto(o.status)),
    clinica: { nome: texto(c.nome) ?? '', slug: texto(c.slug), logo: texto(c.logo) },
    clientePrimeiroNome: texto(o.cliente_primeiro_nome) ?? '',
    profissional: texto(o.profissional),
    validade: String(o.validade ?? '').slice(0, 10),
    enviadoEm: texto(o.enviado_em),
    respondidoEm: texto(o.respondido_em),
    subtotal: num(o.subtotal),
    descontoTipo: desc,
    descontoValor: num(o.desconto_valor),
    total: num(o.total),
    sinalPercentual: numOuNulo(o.sinal_percentual),
    valorSinal: numOuNulo(o.valor_sinal),
    observacoes: texto(o.observacoes),
    pagamentoEscolha: pag,
    pagamentoOnline: o.pagamento_online === true,
    valorPagoOnline: num(o.valor_pago_online),
    souACliente: o.sou_a_cliente === true,
    itens: (Array.isArray(o.itens) ? o.itens : []).map((x) => {
      const i = obj(x);
      return {
        tipo: tipoItem(i.tipo),
        nome: texto(i.nome) ?? '',
        quantidade: num(i.quantidade),
        valorUnitario: num(i.valor_unitario),
        valorBruto: num(i.valor_bruto),
        servicos: (Array.isArray(i.servicos) ? i.servicos : []).map((x) => {
          const sv = obj(x);
          return { nome: texto(sv.nome) ?? '', sessoes: num(sv.sessoes) };
        }),
      };
    }),
  };
}

/** Nome completo para o aceite: duas palavras ou mais, de 3 a 120 letras (o banco confere o mesmo). */
export function nomeAceiteValido(nome: string): boolean {
  const n = nome.trim().replace(/\s+/g, ' ');
  return n.length >= 3 && n.length <= 120 && n.includes(' ');
}
