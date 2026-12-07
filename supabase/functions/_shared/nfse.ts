// ============================================================================
// NFS-e pelo Asaas (item 5.2): o que a emitir-nfse e o asaas-webhook dividem.
// Sem dependência de Deno (testado pelo vitest em src/edge/emitirNfse.test.ts).
// ============================================================================
import type { AsaasInvoice } from './asaas.ts';
import type { SupabaseClient } from './tipos.ts';

export type StatusNota = 'pendente' | 'processando' | 'emitida' | 'erro' | 'cancelada';

/** Colunas de nfse_notas que mudam com a resposta do Asaas. */
export interface EstadoNota {
  status: StatusNota;
  mensagem: string | null;
  numero?: string;
  codigo_verificacao?: string;
  url_pdf?: string;
  url_xml?: string;
}

/** Status da nota no Asaas vira o da nota no app. */
export function estadoDaNota(inv: AsaasInvoice): EstadoNota {
  const desc = inv.statusDescription?.trim() || null;
  let status: StatusNota;
  let mensagem: string | null = null;
  switch (inv.status) {
    case 'AUTHORIZED':
      status = 'emitida';
      break;
    case 'CANCELED':
      status = 'cancelada';
      break;
    case 'ERROR':
      status = 'erro';
      mensagem = desc ?? 'A prefeitura recusou a nota. Confira os dados fiscais no painel do Asaas.';
      break;
    case 'PROCESSING_CANCELLATION':
      // Ainda vale até a prefeitura confirmar o cancelamento.
      status = 'emitida';
      mensagem = 'Cancelamento pedido à prefeitura.';
      break;
    case 'CANCELLATION_DENIED':
      status = 'emitida';
      mensagem = desc ?? 'A prefeitura negou o cancelamento.';
      break;
    default:
      // SCHEDULED, SYNCHRONIZED e o que vier de novo: ainda na prefeitura.
      status = 'processando';
  }
  const estado: EstadoNota = { status, mensagem };
  if (inv.number) estado.numero = String(inv.number);
  if (inv.validationCode) estado.codigo_verificacao = String(inv.validationCode);
  if (inv.pdfUrl) estado.url_pdf = inv.pdfUrl;
  if (inv.xmlUrl) estado.url_xml = inv.xmlUrl;
  return estado;
}

/** Grava a resposta do Asaas na nota e devolve a linha atualizada. */
export async function aplicarNota(svc: SupabaseClient, notaId: string, inv: AsaasInvoice): Promise<unknown> {
  const estado = estadoDaNota(inv);
  const { data, error } = await svc
    .from('nfse_notas')
    .update({ ...estado, externo_id: inv.id })
    .eq('id', notaId)
    .select('*')
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Dia da nota: a data de hoje em São Paulo (YYYY-MM-DD). */
export function dataFiscal(agora: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(agora);
}

/** Erro do Asaas sem o "[POST /invoices → 400]" do fim (vai para a tela). */
export function motivoAsaas(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e ?? '');
  const limpo = msg.replace(/\s*\[[^\]]*\]\s*$/, '').trim();
  if (!limpo || /^Asaas HTTP \d+$/.test(limpo) || /timeout|abort|fetch/i.test(limpo)) {
    return 'O Asaas não respondeu. Tente de novo em alguns minutos.';
  }
  return limpo;
}
