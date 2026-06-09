// ============================================================================
// Helper compartilhado: integração Asaas (PIX + cartão de crédito)
// ----------------------------------------------------------------------------
// A chave de API é POR CLÍNICA (pagamentos_config.chave_api) — multi-tenant.
// Docs: https://docs.asaas.com/
// ============================================================================

export type AsaasAmbiente = 'sandbox' | 'producao';

export function asaasBase(ambiente: AsaasAmbiente): string {
  return ambiente === 'producao'
    ? 'https://api.asaas.com/v3'
    : 'https://sandbox.asaas.com/api/v3';
}

async function asaasFetch(
  ambiente: AsaasAmbiente,
  apiKey: string,
  path: string,
  init?: RequestInit,
): Promise<any> {
  const res = await fetch(asaasBase(ambiente) + path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      access_token: apiKey,
      ...(init?.headers ?? {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const desc = json?.errors?.[0]?.description ?? `Asaas HTTP ${res.status}`;
    throw new Error(desc);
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
}

// CEP válido usado como padrão quando o cliente não informou o seu (o Asaas
// recusa CEPs inexistentes como 00000000). Praça da Sé, SP.
const DEFAULT_CEP = '01001000';

/** Encontra (por cpfCnpj/email) ou cria um cliente no Asaas e retorna o id. */
export async function findOrCreateCustomer(
  ambiente: AsaasAmbiente,
  apiKey: string,
  input: CustomerInput,
): Promise<string> {
  // Tenta achar por cpfCnpj (quando houver) para não duplicar.
  if (input.cpfCnpj) {
    const found = await asaasFetch(
      ambiente,
      apiKey,
      `/customers?cpfCnpj=${encodeURIComponent(input.cpfCnpj)}`,
    );
    if (Array.isArray(found?.data) && found.data.length > 0) return found.data[0].id;
  }
  const created = await asaasFetch(ambiente, apiKey, '/customers', {
    method: 'POST',
    body: JSON.stringify({
      name: input.name,
      email: input.email ?? undefined,
      cpfCnpj: input.cpfCnpj ?? undefined,
      mobilePhone: input.mobilePhone ?? undefined,
    }),
  });
  return created.id;
}

export interface CardInput {
  holderName: string;
  number: string;
  expiryMonth: string;
  expiryYear: string;
  ccv: string;
}

export interface CreatePaymentInput {
  customerId: string;
  metodo: 'pix' | 'cartao_credito';
  valor: number;
  parcelas: number;
  dueDate: string; // YYYY-MM-DD
  description: string;
  externalReference: string; // appointmentId
  card?: CardInput;
  holder?: CustomerInput; // dados do titular (cartão exige)
  remoteIp?: string;
}

export interface CreatePaymentResult {
  id: string;
  status: string; // PENDING | CONFIRMED | RECEIVED | ...
  pixPayload?: string;
  pixQrBase64?: string;
}

/** Cria a cobrança no Asaas. PIX retorna QR; cartão confirma sincronamente. */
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
    body.creditCard = {
      holderName: input.card!.holderName,
      number: input.card!.number,
      expiryMonth: input.card!.expiryMonth,
      expiryYear: input.card!.expiryYear,
      ccv: input.card!.ccv,
    };
    body.creditCardHolderInfo = {
      name: input.holder?.name ?? input.card!.holderName,
      email: input.holder?.email ?? undefined,
      cpfCnpj: input.holder?.cpfCnpj ?? undefined,
      mobilePhone: input.holder?.mobilePhone ?? undefined,
      postalCode: (input.holder?.postalCode ?? '').replace(/\D/g, '') || DEFAULT_CEP,
      addressNumber: input.holder?.addressNumber ?? '1',
    };
    if (input.remoteIp) body.remoteIp = input.remoteIp;
  }

  const payment = await asaasFetch(ambiente, apiKey, '/payments', {
    method: 'POST',
    body: JSON.stringify(body),
  });

  const result: CreatePaymentResult = { id: payment.id, status: payment.status };

  if (input.metodo === 'pix') {
    const qr = await asaasFetch(ambiente, apiKey, `/payments/${payment.id}/pixQrCode`);
    result.pixPayload = qr.payload;
    result.pixQrBase64 = qr.encodedImage;
  }

  return result;
}

/** Status do Asaas que contam como pagamento efetivado. */
export function isPaidStatus(status: string): boolean {
  return status === 'CONFIRMED' || status === 'RECEIVED' || status === 'RECEIVED_IN_CASH';
}
