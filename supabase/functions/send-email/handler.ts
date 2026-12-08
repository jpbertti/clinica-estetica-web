// ============================================================================
// send-email: a regra, sem Deno.serve nem variáveis de ambiente.
// ----------------------------------------------------------------------------
// index.ts lê os segredos e chama processarEmail. Os testes
// (src/edge/sendEmail.test.ts) chamam com um fetch falso.
// ============================================================================
import { enviarEmail, type ConfigEnvio, type ResultadoEnvio } from '../_shared/email/enviar.ts';
import { json, lerCorpo } from '../_shared/http.ts';
import { chamadaInterna } from '../_shared/seguranca.ts';
import type { Modelo } from '../_shared/email/modelos.ts';

export interface DepsEmail {
  segredos: { cronSecret?: string | null; serviceKey?: string | null };
  /** null quando RESEND_API_KEY não está configurada. */
  envio: ConfigEnvio | null;
}

const STATUS: Record<Exclude<ResultadoEnvio, { ok: true }>['code'], number> = {
  modelo_invalido: 400,
  email_invalido: 400,
  chave_invalida: 400,
  dados_invalidos: 400,
  provedor: 502,
};

export async function processarEmail(req: Request, deps: DepsEmail): Promise<Response> {
  // Só servidor chama (trigger, cron, outra função): sem CORS.
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (!chamadaInterna(req.headers, deps.segredos)) return json({ error: 'unauthorized' }, 401);
  if (!deps.envio) return json({ ok: false, code: 'email_nao_configurado' }, 503);

  const corpo = await lerCorpo<{ para: string; modelo: Modelo; dados: unknown; chave: string; responderPara: string }>(req);
  if (!corpo) return json({ ok: false, code: 'invalid_json' }, 400);

  const resultado = await enviarEmail(deps.envio, {
    para: corpo.para as string,
    modelo: corpo.modelo as Modelo,
    dados: corpo.dados,
    chave: corpo.chave,
    responderPara: corpo.responderPara,
  });
  return json(resultado, resultado.ok ? 200 : STATUS[resultado.code]);
}
