// Link de pagamento avulso (item 14.3). Regras puras das telas: a situação do
// link (aberta vira vencida no dia seguinte à validade, mesmo antes do cron),
// as abas da lista, a prévia do total, a validação do formulário, o texto do
// WhatsApp, a leitura do link público e os erros da função pagar-cobranca.
// A escrita é só pelas funções do banco (migration 20270106000000) e o
// pagamento, pela Edge Function pagar-cobranca (PR B).
import type { TomStatus } from '@/utils/statusAgendamento';

export type StatusLink = 'aberta' | 'paga' | 'vencida' | 'cancelada' | 'estornada';
export type TipoItemLink = 'agendamento' | 'produto' | 'livre';

const STATUS: readonly StatusLink[] = ['aberta', 'paga', 'vencida', 'cancelada', 'estornada'];
export const lerStatusLink = (s: string | null | undefined): StatusLink =>
  (STATUS as readonly string[]).includes(s ?? '') ? (s as StatusLink) : 'aberta';
export const lerTipoItem = (s: string | null | undefined): TipoItemLink =>
  s === 'agendamento' || s === 'produto' ? s : 'livre';

/** Aberta com a validade passada já conta como vencida (o cron só roda de madrugada). */
export function statusEfetivo(status: StatusLink, validade: string, hoje: string): StatusLink {
  return status === 'aberta' && validade < hoje ? 'vencida' : status;
}

export const TOM_STATUS_LINK: Record<StatusLink, TomStatus> = {
  aberta: 'info',
  paga: 'success',
  vencida: 'neutral',
  cancelada: 'neutral',
  estornada: 'error',
};

/** Abas da lista: aguardando, pagos e encerrados (vencidos, cancelados e estornados). */
export type AbaLinks = 'abertos' | 'pagos' | 'encerrados';
export const ABAS_LINKS: readonly AbaLinks[] = ['abertos', 'pagos', 'encerrados'];
export function abaDoLink(s: StatusLink): AbaLinks {
  if (s === 'aberta') return 'abertos';
  if (s === 'paga') return 'pagos';
  return 'encerrados';
}

export const VALIDADE_PADRAO_DIAS = 7;
export const VALIDADE_MAX_DIAS = 30;
export const PARCELAS_MAX = 12;
export const ITENS_MAX = 30;
export const QUANTIDADE_MAX = 99;
export const TOTAL_MINIMO = 5;
export const VALOR_MAX = 99999.99;
export const OBSERVACOES_MAX = 500;
export const NOME_ITEM_MAX = 160;

export interface ItemRascunhoLink {
  chave: string;
  tipo: TipoItemLink;
  /** Agendamento ou produto; o item livre não tem. */
  refId: string | null;
  nome: string;
  quantidade: number;
  valorUnitario: number;
}

export const totalDoRascunho = (itens: ItemRascunhoLink[]) =>
  Math.round(itens.reduce((s, i) => s + i.quantidade * (i.valorUnitario || 0), 0) * 100) / 100;

export interface RascunhoLink {
  /** Cliente cadastrada; sem ela, vale o nome e o telefone. */
  clienteId: string | null;
  nome: string;
  telefone: string;
  itens: ItemRascunhoLink[];
  aceitaPix: boolean;
  aceitaCartao: boolean;
  validade: string;
  observacoes: string;
}

export type ErrosLink = Partial<Record<'quem' | 'telefone' | 'itens' | 'formas' | 'validade' | 'observacoes', string>>;

export const soDigitos = (v: string) => v.replace(/\D/g, '');

export function validarLink(r: RascunhoLink, hoje: string): ErrosLink {
  const e: ErrosLink = {};
  const nome = r.nome.trim().replace(/\s+/g, ' ');
  if (!r.clienteId && (nome.length < 3 || nome.length > 120)) e.quem = 'link.erro.quem';
  const tel = soDigitos(r.telefone);
  if (!r.clienteId && tel && !/^[0-9]{10,13}$/.test(tel)) e.telefone = 'link.erro.telefone';
  if (r.itens.length === 0 || r.itens.length > ITENS_MAX) e.itens = 'link.erro.semItens';
  else if (
    r.itens.some(
      (i) =>
        !(i.valorUnitario >= 0.01 && i.valorUnitario <= VALOR_MAX) ||
        i.quantidade < 1 ||
        i.quantidade > QUANTIDADE_MAX ||
        (i.tipo === 'livre' && !i.nome.trim()),
    )
  ) e.itens = 'link.erro.item';
  else if (totalDoRascunho(r.itens) < TOTAL_MINIMO) e.itens = 'link.erro.totalMinimo';
  else if (!r.clienteId && r.itens.some((i) => i.tipo === 'agendamento')) e.itens = 'link.erro.agendamentoSemCliente';
  if (!r.aceitaPix && !r.aceitaCartao) e.formas = 'link.erro.formas';
  if (!r.validade || r.validade < hoje || diasEntre(hoje, r.validade) > VALIDADE_MAX_DIAS) e.validade = 'link.erro.validade';
  if (r.observacoes.length > OBSERVACOES_MAX) e.observacoes = 'link.erro.observacoes';
  return e;
}

/** Itens no formato de criar_cobranca_avulsa. */
export function itensParaSalvar(itens: ItemRascunhoLink[]) {
  return itens.map((i) =>
    i.tipo === 'agendamento'
      ? { tipo: 'agendamento', id: i.refId }
      : i.tipo === 'produto'
        ? { tipo: 'produto', id: i.refId, quantidade: i.quantidade, valor_unitario: i.valorUnitario }
        : { tipo: 'livre', nome: i.nome.trim(), valor_unitario: i.valorUnitario },
  );
}

export function diasEntre(de: string, ate: string): number {
  const d = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return Math.round((d(ate) - d(de)) / 86_400_000);
}

export function somarDias(dia: string, n: number): string {
  const d = new Date(Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10)) + n));
  return d.toISOString().slice(0, 10);
}

export const linkCobranca = (origem: string, token: string) => `${origem.replace(/\/+$/, '')}/pagar/${token}`;

/** Texto do WhatsApp: {cliente} (primeiro nome), {clinica}, {total}, {validade} e {link}. */
export function mensagemLink(
  modelo: string,
  v: { nome: string; clinica: string; total: string; validade: string; link: string },
): string {
  const primeiro = v.nome.trim().split(/\s+/)[0] ?? '';
  return modelo
    .replace(/\{cliente\}/g, primeiro)
    .replace(/\{clinica\}/g, v.clinica)
    .replace(/\{total\}/g, v.total)
    .replace(/\{validade\}/g, v.validade)
    .replace(/\{link\}/g, v.link);
}

/** Ações da página do link conforme a situação (já com a vencida pela data). */
export function acoesDoLink(s: StatusLink) {
  return {
    enviar: s === 'aberta',
    cancelar: s === 'aberta' || s === 'vencida',
  };
}

/** CPF (11) ou CNPJ (14) só com os dígitos; vazio quando o tamanho não serve. */
export function documentoValido(v: string): string | null {
  const d = soDigitos(v);
  return d.length === 11 || d.length === 14 ? d : null;
}

/** "12x de R$ 10,00" e a lista de 1 a N para o cartão. */
export const opcoesParcelas = (max: number) => Array.from({ length: Math.max(1, Math.min(PARCELAS_MAX, max)) }, (_, i) => i + 1);

// ── Link público (/pagar/:token) ───────────────────────────────────────────

export interface ItemLinkPublico {
  tipo: TipoItemLink;
  nome: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
}

export interface LinkPublico {
  status: StatusLink;
  clinica: { nome: string; slug: string | null; logo: string | null };
  primeiroNome: string;
  validade: string;
  total: number;
  observacoes: string | null;
  aceitaPix: boolean;
  aceitaCartao: boolean;
  parcelasMax: number;
  pagamentoOnline: boolean;
  pagoEm: string | null;
  itens: ItemLinkPublico[];
}

const texto = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function lerLinkPublico(json: unknown): LinkPublico | null {
  if (!json || typeof json !== 'object') return null;
  const j = json as Record<string, unknown>;
  const cl = (j.clinica && typeof j.clinica === 'object' ? j.clinica : {}) as Record<string, unknown>;
  const itens = Array.isArray(j.itens) ? j.itens : [];
  return {
    status: lerStatusLink(texto(j.status)),
    clinica: { nome: texto(cl.nome), slug: texto(cl.slug) || null, logo: texto(cl.logo) || null },
    primeiroNome: texto(j.primeiro_nome),
    validade: texto(j.validade).slice(0, 10),
    total: num(j.total),
    observacoes: texto(j.observacoes) || null,
    aceitaPix: j.aceita_pix === true,
    aceitaCartao: j.aceita_cartao === true,
    parcelasMax: Math.max(1, Math.min(PARCELAS_MAX, num(j.parcelas_max) || 1)),
    pagamentoOnline: j.pagamento_online === true,
    pagoEm: texto(j.pago_em) || null,
    itens: itens.flatMap((i) => {
      if (!i || typeof i !== 'object') return [];
      const x = i as Record<string, unknown>;
      return [
        {
          tipo: lerTipoItem(texto(x.tipo)),
          nome: texto(x.nome),
          quantidade: num(x.quantidade) || 1,
          valorUnitario: num(x.valor_unitario),
          valorTotal: num(x.valor_total),
        },
      ];
    }),
  };
}

/** O link ainda aceita pagamento (aberto, no prazo, com alguma forma e a clínica recebendo). */
export const linkPagavel = (l: LinkPublico) =>
  l.status === 'aberta' && l.pagamentoOnline && (l.aceitaPix || l.aceitaCartao);

const ERROS_PAGAR: Record<string, string> = {
  link_not_found: 'pagar.erro.naoEncontrado',
  already_paid: 'pagar.erro.jaPago',
  link_not_payable: 'pagar.erro.indisponivel',
  link_expired: 'pagar.erro.vencido',
  too_many_attempts: 'pagar.erro.tentativas',
  gateway_not_configured: 'pagar.erro.semGateway',
  method_not_accepted: 'pagar.erro.forma',
  cpf_required: 'pagar.erro.cpf',
  previous_charge_active: 'pagar.erro.anteriorAtiva',
  payment_in_progress: 'pagar.erro.emAndamento',
  payment_not_found: 'pagar.erro.generico',
};

/** Chave do texto para o código de erro da pagar-cobranca (o resto vira o genérico). */
export const chaveErroPagar = (code: string | null | undefined) => ERROS_PAGAR[code ?? ''] ?? 'pagar.erro.generico';
