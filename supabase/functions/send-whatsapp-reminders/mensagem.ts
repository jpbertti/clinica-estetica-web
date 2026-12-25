// Tipos dos adapters e corpo do modelo da Meta, sem nada do Deno (os testes usam).

/** definitivo: o provedor recusou a mensagem, e repetir daria o mesmo erro. */
export type SendResult = { ok: boolean; error?: string; definitivo?: boolean };

/** Dados soltos do lembrete, para provedor que só aceita modelo aprovado. */
export type Variaveis = Record<string, string>;

export interface WhatsAppProvider {
  /** Identificador gravado em lembretes_log.provider. */
  readonly name: string;
  /** Envia `message` para `to` (telefone E.164, ex: 5511999998888). */
  send(to: string, message: string, variaveis: Variaveis): Promise<SendResult>;
}

const PARAMS_PADRAO = 'cliente,clinica,servico,profissional,data,hora,link';

/** Corpo do pedido à Cloud API para um modelo aprovado. */
export function corpoModeloMeta(
  to: string,
  variaveis: Variaveis,
  modelo: { nome: string; idioma?: string; params?: string },
): Record<string, unknown> {
  const chaves = (modelo.params || PARAMS_PADRAO).split(',').map((c) => c.trim()).filter(Boolean);
  return {
    messaging_product: 'whatsapp',
    to,
    type: 'template',
    template: {
      name: modelo.nome,
      language: { code: modelo.idioma || 'pt_BR' },
      components: [
        {
          type: 'body',
          // O WhatsApp recusa parâmetro vazio, com quebra de linha ou muitos espaços.
          parameters: chaves.map((c) => ({
            type: 'text',
            text: (variaveis[c] ?? '').replace(/\s+/g, ' ').trim() || 'não informado',
          })),
        },
      ],
    },
  };
}
