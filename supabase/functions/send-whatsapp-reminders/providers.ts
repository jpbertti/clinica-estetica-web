// ============================================================================
// Adapters de envio de WhatsApp — padrão "infra agnóstica primeiro".
//
// A função de lembretes não conhece o provedor: ela só chama `provider.send()`.
// Trocar de provedor = trocar a env `WHATSAPP_PROVIDER`. O default é o
// adapter SIMULADO, que não envia nada (apenas registra no log), permitindo
// validar toda a mecânica (janela, dedupe, template, histórico) sem custo nem
// risco de ban.
//
// Modelo de negócio: NÚMERO CENTRAL DA PLATAFORMA — as credenciais ficam em
// envs globais da função (Supabase secrets), não por clínica.
// ============================================================================

import { corpoModeloMeta, type SendResult, type Variaveis, type WhatsAppProvider } from './mensagem.ts';

/** 400, 404 e 422 dizem que o pedido está errado (número inexistente, por exemplo). */
const recusado = (status: number) => status === 400 || status === 404 || status === 422;

/** Lê uma env obrigatória; lança erro claro se faltar. */
function requireEnv(key: string): string {
  const v = Deno.env.get(key);
  if (!v) throw new Error(`Env obrigatória ausente: ${key}`);
  return v;
}

// ----------------------------------------------------------------------------
// SIMULADO (default) — não envia, só loga. Marca status 'simulado' no log.
// ----------------------------------------------------------------------------
class SimulatedProvider implements WhatsAppProvider {
  readonly name = 'simulado';
  send(to: string, message: string): Promise<SendResult> {
    console.log(`[whatsapp:simulado] ENVIARIA para ${to}:\n${message}`);
    return Promise.resolve({ ok: true });
  }
}

// ----------------------------------------------------------------------------
// EVOLUTION API (não-oficial, via QR code). Barato/rápido, risco de ban.
// Envs: EVOLUTION_URL, EVOLUTION_API_KEY, EVOLUTION_INSTANCE
// ----------------------------------------------------------------------------
/** Um envio travado não pode segurar o lote inteiro de lembretes. */
const SEND_TIMEOUT_MS = 15_000;

class EvolutionProvider implements WhatsAppProvider {
  readonly name = 'evolution';
  async send(to: string, message: string): Promise<SendResult> {
    try {
      const url = requireEnv('EVOLUTION_URL').replace(/\/$/, '');
      const apiKey = requireEnv('EVOLUTION_API_KEY');
      const instance = requireEnv('EVOLUTION_INSTANCE');
      const res = await fetch(`${url}/message/sendText/${instance}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: apiKey },
        body: JSON.stringify({ number: to, text: message }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      if (!res.ok) {
        return { ok: false, error: `Evolution HTTP ${res.status}: ${await res.text()}`, definitivo: recusado(res.status) };
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  }
}

// ----------------------------------------------------------------------------
// META / WhatsApp Cloud API (oficial). Estável, sem ban, custo por mensagem.
// Lembrete é conversa iniciada pela clínica: fora da janela de 24 h, o WhatsApp
// só entrega modelo aprovado. Texto livre é aceito pela API e some depois, sem
// erro na hora, então sem META_TEMPLATE o envio falha aqui, com o motivo.
//
// Envs: META_TOKEN, META_PHONE_ID, META_TEMPLATE (nome do modelo aprovado) e,
// opcionais, META_TEMPLATE_LANG (pt_BR), META_TEMPLATE_PARAMS (o que vai em
// {{1}}, {{2}}... do corpo do modelo, nesta ordem) e META_GRAPH_VERSION.
// ----------------------------------------------------------------------------
class MetaCloudProvider implements WhatsAppProvider {
  readonly name = 'meta';
  async send(to: string, _message: string, variaveis: Variaveis): Promise<SendResult> {
    try {
      const token = requireEnv('META_TOKEN');
      const phoneId = requireEnv('META_PHONE_ID');
      const nome = requireEnv('META_TEMPLATE');
      const versao = Deno.env.get('META_GRAPH_VERSION') ?? 'v26.0';
      const res = await fetch(`https://graph.facebook.com/${versao}/${phoneId}/messages`, {
        method: 'POST',
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(
          corpoModeloMeta(to, variaveis, {
            nome,
            idioma: Deno.env.get('META_TEMPLATE_LANG'),
            params: Deno.env.get('META_TEMPLATE_PARAMS'),
          }),
        ),
      });
      if (!res.ok) {
        return { ok: false, error: `Meta HTTP ${res.status}: ${await res.text()}`, definitivo: recusado(res.status) };
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  }
}

/** Fábrica: escolhe o adapter pela env WHATSAPP_PROVIDER (default: simulado). */
export function getProvider(): WhatsAppProvider {
  const choice = (Deno.env.get('WHATSAPP_PROVIDER') ?? 'simulado').toLowerCase();
  switch (choice) {
    case 'evolution':
      return new EvolutionProvider();
    case 'meta':
      return new MetaCloudProvider();
    case 'simulado':
    case 'simulated':
      return new SimulatedProvider();
    default:
      console.warn(`[whatsapp] WHATSAPP_PROVIDER desconhecido: "${choice}". Usando simulado.`);
      return new SimulatedProvider();
  }
}
