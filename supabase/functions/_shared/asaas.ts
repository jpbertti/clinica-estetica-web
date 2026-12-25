// ============================================================================
// Helper compartilhado: integração Asaas (PIX + cartão de crédito)
// ----------------------------------------------------------------------------
// A chave de API é POR CLÍNICA, guardada no Vault (rpc pagamento_segredos).
// Docs: https://docs.asaas.com/
// ============================================================================

export type AsaasAmbiente = 'sandbox' | 'producao';

export function asaasBase(ambiente: AsaasAmbiente): string {
  if (ambiente === 'producao') return 'https://api.asaas.com/v3';
  // Testes de ponta a ponta (CI): um Asaas falso no lugar do sandbox. Nunca
  // muda a produção; a variável só existe no Supabase local do CI.
  const teste = (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get(
    'ASAAS_SANDBOX_URL_TESTE',
  );
  return teste || 'https://sandbox.asaas.com/api/v3';
}

const ASAAS_TIMEOUT_MS = 15_000;

/** Erro que o Asaas devolve no corpo. */
type AsaasErro = { errors?: { description?: string }[] };

/** Lista paginada do Asaas. */
type AsaasLista<T> = { data?: T[] };

/** Cartão como o Asaas devolve (só bandeira e 4 finais). */
type AsaasCartao = { creditCardBrand?: string | null; creditCardNumber?: string | null };

/** Cobrança no Asaas (só os campos que o app lê). */
export interface AsaasPayment {
  id: string;
  status: string;
  value: number;
  /** Estornos da cobrança, inclusive os parciais. */
  refunds?: { status?: string; value?: number }[] | null;
  deleted?: boolean;
  externalReference?: string | null;
  subscription?: string | null;
  installment?: string | null;
  installmentValue?: number | null;
  dueDate?: string | null;
  /** BOLETO, CREDIT_CARD, PIX ou UNDEFINED (a pessoa escolhe na fatura). */
  billingType?: string | null;
  invoiceUrl?: string | null;
  bankSlipUrl?: string | null;
  creditCard?: AsaasCartao | null;
}

/** Chama a API do Asaas. `T` é o formato que quem chama lê da resposta. */
async function asaasFetch<T = unknown>(
  ambiente: AsaasAmbiente,
  apiKey: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(asaasBase(ambiente) + path, {
    ...init,
    // Asaas fora do ar não pode travar a função: desiste em 15s.
    signal: init?.signal ?? AbortSignal.timeout(ASAAS_TIMEOUT_MS),
    headers: {
      'Content-Type': 'application/json',
      access_token: apiKey,
      ...(init?.headers ?? {}),
    },
  });
  const json = (await res.json().catch(() => ({}))) as T & AsaasErro;
  if (!res.ok) {
    const desc = json?.errors?.[0]?.description ?? `Asaas HTTP ${res.status}`;
    // Etapa que falhou (sem ids) — ajuda a diagnosticar sem expor dados.
    const etapa = `${init?.method ?? 'GET'} ${path.split('?')[0].replace(/\/(pay|cus|sub|wh|inv)_[A-Za-z0-9]+/g, '/:id')}`;
    console.error('[asaas]', res.status, etapa, JSON.stringify(json?.errors ?? json));
    throw new Error(`${desc} [${etapa} → ${res.status}]`);
  }
  return json;
}

export interface CustomerInput {
  name: string;
  email?: string | null;
  cpfCnpj?: string | null;
  mobilePhone?: string | null;
  postalCode?: string | null; // CEP do titular (cartão) — Asaas exige válido
  addressNumber?: string | null;
  /** Dono do cliente no Asaas (id da clínica ou do usuário). */
  externalReference?: string | null;
}

/**
 * Encontra ou cria o cliente no Asaas e retorna o id.
 * Com externalReference (o dono: clínica ou usuário), só reaproveita o cliente
 * que já é desse dono. Achar pelo CPF/CNPJ não basta: o documento é digitado
 * por quem chama e pode ser de outra clínica ou pessoa (C20).
 */
export async function findOrCreateCustomer(
  ambiente: AsaasAmbiente,
  apiKey: string,
  input: CustomerInput,
): Promise<string> {
  if (input.externalReference) {
    const own = await asaasFetch<AsaasLista<{ id: string }>>(
      ambiente,
      apiKey,
      `/customers?externalReference=${encodeURIComponent(input.externalReference)}`,
    );
    if (Array.isArray(own.data) && own.data.length > 0) return own.data[0].id;
  } else if (input.cpfCnpj) {
    // Sem dono informado (uso antigo): procura pelo documento para não duplicar.
    const found = await asaasFetch<AsaasLista<{ id: string }>>(
      ambiente,
      apiKey,
      `/customers?cpfCnpj=${encodeURIComponent(input.cpfCnpj)}`,
    );
    if (Array.isArray(found.data) && found.data.length > 0) return found.data[0].id;
  }
  const created = await asaasFetch<{ id: string }>(ambiente, apiKey, '/customers', {
    method: 'POST',
    body: JSON.stringify({
      name: input.name,
      email: input.email ?? undefined,
      cpfCnpj: input.cpfCnpj ?? undefined,
      mobilePhone: input.mobilePhone ?? undefined,
      externalReference: input.externalReference ?? undefined,
    }),
  });
  return created.id;
}

export interface CreatePaymentInput {
  customerId: string;
  metodo: 'pix' | 'cartao_credito';
  valor: number;
  parcelas: number;
  dueDate: string; // YYYY-MM-DD
  description: string;
  externalReference: string; // id do agendamento ou da clínica (plano parcelado)
}

export interface CreatePaymentResult {
  id: string;
  status: string; // PENDING | CONFIRMED | RECEIVED | ...
  pixPayload?: string;
  pixQrBase64?: string;
  /** Página de pagamento do Asaas (onde o cartão é digitado). */
  invoiceUrl?: string | null;
  installmentCount?: number | null;
  installmentValue?: number | null;
}

/**
 * Cria a cobrança no Asaas. PIX retorna o QR. Cartão não leva os dados do
 * cartão (item 2.14): volta o `invoiceUrl`, a página do Asaas onde a pessoa
 * digita o cartão; a confirmação chega pelo webhook.
 */
export async function createPayment(
  ambiente: AsaasAmbiente,
  apiKey: string,
  input: CreatePaymentInput,
): Promise<CreatePaymentResult> {
  const body: Record<string, unknown> = {
    customer: input.customerId,
    value: Number(input.valor.toFixed(2)),
    dueDate: input.dueDate,
    description: input.description,
    externalReference: input.externalReference,
  };

  if (input.metodo === 'pix') {
    body.billingType = 'PIX';
  } else {
    body.billingType = 'CREDIT_CARD';
    if (input.parcelas > 1) {
      body.installmentCount = input.parcelas;
      body.totalValue = Number(input.valor.toFixed(2));
      delete body.value;
    }
  }

  const payment = await asaasFetch<AsaasPayment>(ambiente, apiKey, '/payments', {
    method: 'POST',
    body: JSON.stringify(body),
  });

  const result: CreatePaymentResult = {
    id: payment.id,
    status: payment.status,
    invoiceUrl: payment.invoiceUrl ?? null,
    installmentCount: input.parcelas > 1 ? input.parcelas : null,
    installmentValue: payment.installmentValue ?? null,
  };

  if (input.metodo === 'pix') {
    try {
      const qr = await getPixQrCode(ambiente, apiKey, payment.id);
      result.pixPayload = qr.payload;
      result.pixQrBase64 = qr.encodedImage;
    } catch (e) {
      // Sem QR (ex.: conta da clínica sem chave Pix): não deixa cobrança órfã.
      await asaasFetch(ambiente, apiKey, `/payments/${payment.id}`, { method: 'DELETE' }).catch(() => {});
      console.error('[asaas] QR Pix indisponível:', (e as Error).message);
      throw new ErroParaUsuario('PIX indisponível nesta clínica no momento. Pague com cartão ou na clínica.');
    }
  }

  return result;
}

/** Status do Asaas que contam como pagamento efetivado. */
export function isPaidStatus(status: string): boolean {
  return status === 'CONFIRMED' || status === 'RECEIVED' || status === 'RECEIVED_IN_CASH';
}

// ============================================================================
// Assinaturas recorrentes (mensalidade do SaaS — conta da plataforma)
// ============================================================================

export type Ciclo = 'mensal' | 'semestral' | 'anual';
export type FormaAssinatura = 'cartao' | 'pix' | 'boleto';

const CYCLE_MAP: Record<Ciclo, string> = {
  mensal: 'MONTHLY',
  semestral: 'SEMIANNUALLY',
  anual: 'YEARLY',
};
const BILLING_MAP: Record<FormaAssinatura, string> = {
  cartao: 'CREDIT_CARD',
  pix: 'PIX',
  boleto: 'BOLETO',
};

export interface CreateSubscriptionInput {
  customerId: string;
  forma: FormaAssinatura;
  ciclo: Ciclo;
  valor: number; // total cobrado a cada ciclo
  nextDueDate: string; // YYYY-MM-DD
  description: string;
  externalReference: string; // clinicaId
}

/**
 * Cria a assinatura recorrente no Asaas, sem dados de cartão (item 2.14). No
 * cartão, a clínica paga a 1ª fatura na página do Asaas e o cartão fica salvo
 * na assinatura para as cobranças seguintes.
 */
export async function createSubscription(
  ambiente: AsaasAmbiente,
  apiKey: string,
  input: CreateSubscriptionInput,
): Promise<{ id: string; status: string }> {
  const sub = await asaasFetch<{ id: string; status: string }>(ambiente, apiKey, '/subscriptions', {
    method: 'POST',
    body: JSON.stringify({
      customer: input.customerId,
      billingType: BILLING_MAP[input.forma],
      value: Number(input.valor.toFixed(2)),
      cycle: CYCLE_MAP[input.ciclo],
      nextDueDate: input.nextDueDate,
      description: input.description,
      externalReference: input.externalReference,
    }),
  });
  return { id: sub.id, status: sub.status };
}

export async function cancelSubscription(
  ambiente: AsaasAmbiente,
  apiKey: string,
  subscriptionId: string,
): Promise<void> {
  await asaasFetch(ambiente, apiKey, `/subscriptions/${subscriptionId}`, { method: 'DELETE' });
}

/**
 * Muda a forma de pagamento da assinatura (e das cobranças ainda não pagas).
 * Sem dados de cartão: no cartão, a clínica paga a próxima fatura na página do
 * Asaas e o cartão fica salvo (item 2.14).
 */
export async function updateSubscriptionForma(
  ambiente: AsaasAmbiente,
  apiKey: string,
  subscriptionId: string,
  forma: FormaAssinatura,
): Promise<void> {
  await asaasFetch(ambiente, apiKey, `/subscriptions/${subscriptionId}`, {
    method: 'PUT',
    body: JSON.stringify({ billingType: BILLING_MAP[forma], updatePendingPayments: true }),
  });
}

/**
 * Atualiza valor + ciclo da assinatura (troca de plano). Com
 * `atualizarPendentes`, as cobranças da recorrência ainda não pagas também
 * passam ao novo valor: a troca vale a partir delas. O período já pago não muda.
 */
export async function updateSubscriptionPlan(
  ambiente: AsaasAmbiente,
  apiKey: string,
  subscriptionId: string,
  input: { valor: number; ciclo: Ciclo; atualizarPendentes?: boolean },
): Promise<void> {
  await asaasFetch(ambiente, apiKey, `/subscriptions/${subscriptionId}`, {
    method: 'PUT',
    body: JSON.stringify({
      value: Number(input.valor.toFixed(2)),
      cycle: CYCLE_MAP[input.ciclo],
      updatePendingPayments: input.atualizarPendentes === true,
    }),
  });
}

/** Valor e ciclo atuais da recorrência no Asaas. */
export async function getSubscription(
  ambiente: AsaasAmbiente,
  apiKey: string,
  subscriptionId: string,
): Promise<{ id: string; value: number; cycle: string; status: string }> {
  return await asaasFetch(ambiente, apiKey, `/subscriptions/${encodeURIComponent(subscriptionId)}`);
}

/**
 * Cobrança avulsa na conta da plataforma (diferença da troca de plano). A
 * forma fica em aberto: a clínica escolhe Pix, boleto ou cartão na fatura.
 */
export async function createCobrancaAvulsa(
  ambiente: AsaasAmbiente,
  apiKey: string,
  input: { customerId: string; valor: number; dueDate: string; description: string; externalReference: string },
): Promise<{ id: string; invoiceUrl: string | null }> {
  const p = await asaasFetch<AsaasPayment>(ambiente, apiKey, '/payments', {
    method: 'POST',
    body: JSON.stringify({
      customer: input.customerId,
      billingType: 'UNDEFINED',
      value: Number(input.valor.toFixed(2)),
      dueDate: input.dueDate,
      description: input.description,
      externalReference: input.externalReference,
    }),
  });
  return { id: p.id, invoiceUrl: p.invoiceUrl ?? null };
}

/** Atualiza o valor de uma cobrança PENDENTE (usado p/ aplicar cupom na 1ª fatura). */
export async function updatePaymentValue(
  ambiente: AsaasAmbiente,
  apiKey: string,
  paymentId: string,
  value: number,
): Promise<void> {
  await asaasFetch(ambiente, apiKey, `/payments/${paymentId}`, {
    method: 'PUT',
    body: JSON.stringify({ value: Number(value.toFixed(2)) }),
  });
}

/** Cobranças geradas por uma assinatura (a primeira já nasce com o vencimento). */
export async function listSubscriptionPayments(
  ambiente: AsaasAmbiente,
  apiKey: string,
  subscriptionId: string,
): Promise<AsaasPayment[]> {
  const res = await asaasFetch<AsaasLista<AsaasPayment>>(ambiente, apiKey, `/subscriptions/${subscriptionId}/payments`);
  return Array.isArray(res.data) ? res.data : [];
}

/** QR/copia-e-cola do PIX de uma cobrança específica. */
export async function getPixQrCode(
  ambiente: AsaasAmbiente,
  apiKey: string,
  paymentId: string,
): Promise<{ payload?: string; encodedImage?: string }> {
  return await asaasFetch(ambiente, apiKey, `/payments/${paymentId}/pixQrCode`);
}

// ============================================================================
// Reconsulta de pagamento e cadastro de webhook (Fase 1)
// ============================================================================

/** Busca a cobrança direto no Asaas (fonte da verdade para o webhook). */
export async function getPayment(
  ambiente: AsaasAmbiente,
  apiKey: string,
  paymentId: string,
): Promise<AsaasPayment> {
  return await asaasFetch(ambiente, apiKey, `/payments/${encodeURIComponent(paymentId)}`);
}

/** Remove uma cobrança ainda não paga (Pix substituído ou duplicado). */
export async function cancelPayment(
  ambiente: AsaasAmbiente,
  apiKey: string,
  paymentId: string,
): Promise<void> {
  // Cobrança parcelada: remove o parcelamento inteiro, não só a 1ª parcela.
  const p = await getPayment(ambiente, apiKey, paymentId).catch(() => null);
  if (p?.installment) {
    await asaasFetch(ambiente, apiKey, `/installments/${encodeURIComponent(p.installment)}`, { method: 'DELETE' });
    return;
  }
  await asaasFetch(ambiente, apiKey, `/payments/${encodeURIComponent(paymentId)}`, { method: 'DELETE' });
}

/**
 * O dinheiro voltou. Pedido ou em andamento (REFUND_REQUESTED,
 * REFUND_IN_PROGRESS) ainda não conta: pode ser negado, e o Asaas avisa de novo
 * quando conclui.
 */
export function isRefundStatus(status: string): boolean {
  return status === 'REFUNDED';
}

/**
 * Contestação do cartão em aberto. Se for aceita, o Asaas manda REFUNDED; se a
 * loja ganhar, passa por AWAITING_CHARGEBACK_REVERSAL e volta a ficar paga.
 */
export function isChargebackStatus(status: string): boolean {
  return status === 'CHARGEBACK_REQUESTED' || status === 'CHARGEBACK_DISPUTE';
}

/** Estorno ou contestação ainda sem desfecho: a cobrança não está paga nem estornada. */
export function isEstornoEmAndamento(status: string): boolean {
  return (
    isChargebackStatus(status) ||
    status === 'REFUND_REQUESTED' ||
    status === 'REFUND_IN_PROGRESS' ||
    status === 'AWAITING_CHARGEBACK_REVERSAL'
  );
}

/** Quanto desta cobrança já voltou (estornos concluídos). */
export function valorEstornado(p: Pick<AsaasPayment, 'refunds'>): number {
  const total = (p.refunds ?? []).filter((r) => r.status === 'DONE').reduce((s, r) => s + Number(r.value ?? 0), 0);
  return Math.round(total * 100) / 100;
}

/** Testa se a chave de API é válida (lista 1 cliente). */
export async function validateApiKey(ambiente: AsaasAmbiente, apiKey: string): Promise<boolean> {
  const res = await fetch(asaasBase(ambiente) + '/customers?limit=1', {
    headers: { access_token: apiKey },
    signal: AbortSignal.timeout(ASAAS_TIMEOUT_MS),
  });
  return res.ok;
}

export const PAYMENT_WEBHOOK_EVENTS = [
  'PAYMENT_CONFIRMED',
  'PAYMENT_RECEIVED',
  'PAYMENT_OVERDUE',
  'PAYMENT_DELETED',
  'PAYMENT_REFUNDED',
  'PAYMENT_PARTIALLY_REFUNDED',
  'PAYMENT_REFUND_DENIED',
  'PAYMENT_CHARGEBACK_REQUESTED',
  'PAYMENT_CHARGEBACK_DISPUTE',
  // Nota fiscal (item 5.2): a resposta da prefeitura chega depois.
  'INVOICE_SYNCHRONIZED',
  'INVOICE_AUTHORIZED',
  'INVOICE_PROCESSING_CANCELLATION',
  'INVOICE_CANCELED',
  'INVOICE_CANCELLATION_DENIED',
  'INVOICE_ERROR',
];

export async function createWebhook(
  ambiente: AsaasAmbiente,
  apiKey: string,
  input: { name: string; url: string; email: string; authToken: string; events?: string[] },
): Promise<string> {
  const res = await asaasFetch<{ id: string }>(ambiente, apiKey, '/webhooks', {
    method: 'POST',
    body: JSON.stringify({
      name: input.name,
      url: input.url,
      email: input.email,
      enabled: true,
      interrupted: false,
      apiVersion: 3,
      authToken: input.authToken,
      sendType: 'SEQUENTIALLY',
      events: input.events ?? PAYMENT_WEBHOOK_EVENTS,
    }),
  });
  return res.id;
}

export async function deleteWebhook(ambiente: AsaasAmbiente, apiKey: string, webhookId: string): Promise<void> {
  await asaasFetch(ambiente, apiKey, `/webhooks/${encodeURIComponent(webhookId)}`, { method: 'DELETE' });
}

/** Token aleatório (hex) para o webhook — o Asaas exige 32 a 255 caracteres. */
export function randomToken(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Comparação de strings em tempo constante (tokens de webhook). */
export { safeEqual } from './seguranca.ts';
import { ErroParaUsuario } from './seguranca.ts';

// ---------------------------------------------------------------------------
// Nota fiscal de serviço (NFS-e), item 5.2. Docs: /v3/invoices
// ---------------------------------------------------------------------------

/** Nota no Asaas (só o que o app usa). */
export interface AsaasInvoice {
  id: string;
  /** SCHEDULED | SYNCHRONIZED | AUTHORIZED | PROCESSING_CANCELLATION | CANCELED | CANCELLATION_DENIED | ERROR */
  status: string;
  statusDescription?: string | null;
  number?: string | null;
  validationCode?: string | null;
  pdfUrl?: string | null;
  xmlUrl?: string | null;
}

export interface CreateInvoiceInput {
  /** Cobrança do Asaas (pagamento online) ou, sem ela, o cliente. */
  payment?: string;
  customer?: string;
  serviceDescription: string;
  observations: string;
  value: number;
  deductions: number;
  /** YYYY-MM-DD */
  effectiveDate: string;
  municipalServiceId?: string;
  municipalServiceCode?: string;
  municipalServiceName: string;
  externalReference: string;
  taxes: { retainIss: boolean; iss: number; cofins: number; csll: number; inss: number; ir: number; pis: number };
}

/** Agenda a nota (o Asaas manda para a prefeitura na data informada). */
export async function criarNota(ambiente: AsaasAmbiente, apiKey: string, input: CreateInvoiceInput): Promise<AsaasInvoice> {
  return await asaasFetch(ambiente, apiKey, '/invoices', { method: 'POST', body: JSON.stringify(input) });
}

/** Manda a nota agendada para a prefeitura agora. */
export async function emitirAgora(ambiente: AsaasAmbiente, apiKey: string, invoiceId: string): Promise<AsaasInvoice> {
  return await asaasFetch(ambiente, apiKey, `/invoices/${encodeURIComponent(invoiceId)}/authorize`, { method: 'POST' });
}

export async function consultarNota(ambiente: AsaasAmbiente, apiKey: string, invoiceId: string): Promise<AsaasInvoice> {
  return await asaasFetch(ambiente, apiKey, `/invoices/${encodeURIComponent(invoiceId)}`);
}

export async function cancelarNota(ambiente: AsaasAmbiente, apiKey: string, invoiceId: string): Promise<AsaasInvoice> {
  return await asaasFetch(ambiente, apiKey, `/invoices/${encodeURIComponent(invoiceId)}/cancel`, { method: 'POST' });
}
