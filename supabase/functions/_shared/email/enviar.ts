// ============================================================================
// Envio de e-mail transacional pelo Resend (fase 5, item 5.1)
// ----------------------------------------------------------------------------
// Valida o pedido, monta o modelo e chama a API do Resend. Sem Deno: quem usa
// passa a chave e o fetch (os testes passam um fetch falso).
//
// - Endereço `@importado.invalid` (cliente importada sem e-mail, item 5.4)
//   nunca é enviado: volta { ok: true, pulado }.
// - `chave` vira o Idempotency-Key do Resend: o mesmo pedido repetido em 24 h
//   (reenvio de webhook, cron rodando duas vezes) não sai em dobro.
// - O erro do provedor fica no log; quem chamou recebe só o código.
// ============================================================================
import { ehModelo, montarEmail, PUBLICO, validarDados, type Modelo } from './modelos.ts';

export const RESEND_URL = 'https://api.resend.com/emails';
export const DOMINIO_IMPORTADO = '@importado.invalid';
export const REMETENTE_PADRAO = 'naoresponda@lembre.app.br';

export interface ConfigEnvio {
  /** RESEND_API_KEY. */
  apiKey: string;
  /** Endereço de envio, no domínio verificado no Resend. */
  remetente: string;
  fetch?: typeof fetch;
}

export interface PedidoEmail {
  para: string;
  modelo: Modelo;
  dados: unknown;
  /** Identificador do envio (ex.: `recibo:<pagamento>`), para não duplicar. */
  chave?: string;
  /** Resposta vai para este endereço (ex.: o e-mail da clínica). */
  responderPara?: string;
}

export type ResultadoEnvio =
  | { ok: true; id: string }
  | { ok: true; pulado: 'endereco_importado' }
  | { ok: false; code: 'modelo_invalido' | 'email_invalido' | 'chave_invalida' }
  | { ok: false; code: 'dados_invalidos'; campo: string }
  | { ok: false; code: 'provedor'; status: number };

const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const CHAVE_RE = /^[\w:.-]{1,256}$/;

export function emailValido(v: unknown): v is string {
  return typeof v === 'string' && v.length <= 254 && EMAIL_RE.test(v);
}

export function ehImportado(email: string): boolean {
  return email.toLowerCase().endsWith(DOMINIO_IMPORTADO);
}

/** Nome que aparece como remetente, sem caracteres que quebram o cabeçalho. */
function nomeRemetente(modelo: Modelo, dados: { clinica?: string }): string {
  const nome = PUBLICO[modelo] === 'cliente' && dados.clinica ? `${dados.clinica} via Lembrê` : 'Lembrê';
  return nome.replace(/["<>\\\r\n]/g, '').trim();
}

export async function enviarEmail(config: ConfigEnvio, pedido: PedidoEmail): Promise<ResultadoEnvio> {
  if (!ehModelo(pedido.modelo)) return { ok: false, code: 'modelo_invalido' };
  if (!emailValido(pedido.para)) return { ok: false, code: 'email_invalido' };
  if (pedido.responderPara !== undefined && !emailValido(pedido.responderPara)) return { ok: false, code: 'email_invalido' };
  if (pedido.chave !== undefined && !CHAVE_RE.test(pedido.chave)) return { ok: false, code: 'chave_invalida' };
  if (ehImportado(pedido.para)) return { ok: true, pulado: 'endereco_importado' };

  const validacao = validarDados(pedido.modelo, pedido.dados);
  if (!validacao.ok) return { ok: false, code: 'dados_invalidos', campo: validacao.campo };

  const email = montarEmail(pedido.modelo, validacao.dados);
  const corpo: Record<string, unknown> = {
    from: `"${nomeRemetente(pedido.modelo, validacao.dados as { clinica?: string })}" <${config.remetente}>`,
    to: [pedido.para],
    subject: email.assunto,
    html: email.html,
    text: email.texto,
    tags: [{ name: 'modelo', value: pedido.modelo }],
  };
  if (pedido.responderPara) corpo.reply_to = pedido.responderPara;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.apiKey}`,
    'Content-Type': 'application/json',
  };
  if (pedido.chave) headers['Idempotency-Key'] = pedido.chave;

  const resp = await (config.fetch ?? fetch)(RESEND_URL, { method: 'POST', headers, body: JSON.stringify(corpo) });
  if (!resp.ok) {
    const detalhe = await resp.text().catch(() => '');
    console.error(`[email] Resend ${resp.status} (${pedido.modelo}): ${detalhe.slice(0, 300)}`);
    return { ok: false, code: 'provedor', status: resp.status };
  }
  const dados = (await resp.json().catch(() => ({}))) as { id?: string };
  return { ok: true, id: String(dados.id ?? '') };
}
