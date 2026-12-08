// ============================================================================
// E-mail a partir de outra Edge Function (lê os segredos do ambiente).
// ----------------------------------------------------------------------------
// O e-mail é um aviso a mais: sem RESEND_API_KEY ou com erro no Resend, o
// fluxo que chamou (cadastro, webhook, cron) segue igual. Só fica no log.
//
// Secrets: RESEND_API_KEY; EMAIL_REMETENTE e APP_URL (opcionais).
// ============================================================================
import { enviarEmail, REMETENTE_PADRAO, type PedidoEmail, type ResultadoEnvio } from './enviar.ts';
import { adminsDaClinica, clinicaParaEmail, type ClinicaEmail, type Destinatario } from './destinatarios.ts';
import type { DadosModelo, Modelo } from './modelos.ts';
import type { SupabaseClient } from '../tipos.ts';

export const APP_URL_PADRAO = 'https://lembre.app.br';

/** Link absoluto para uma rota do app (ex.: `/login`). */
export function linkApp(caminho: string): string {
  const base = (Deno.env.get('APP_URL') || APP_URL_PADRAO).replace(/\/+$/, '');
  return `${base}${caminho}`;
}

/** Envia se o e-mail estiver configurado; nunca lança. */
export async function avisarPorEmail(pedido: PedidoEmail): Promise<ResultadoEnvio | null> {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey) return null;
  try {
    const r = await enviarEmail({ apiKey, remetente: Deno.env.get('EMAIL_REMETENTE') || REMETENTE_PADRAO }, pedido);
    if (!r.ok) console.error(`[email] ${pedido.modelo} não enviado: ${JSON.stringify(r)}`);
    return r;
  } catch (e) {
    console.error(`[email] ${pedido.modelo} falhou:`, e instanceof Error ? e.message : String(e));
    return null;
  }
}

/**
 * Um e-mail para cada admin ativo da clínica. A chave de cada envio leva o id
 * do admin (o Resend recusa a mesma chave com outro destinatário).
 */
export async function avisarAdmins<M extends Modelo>(
  svc: SupabaseClient,
  clinicaId: string,
  modelo: M,
  chave: string,
  dados: (admin: Destinatario, clinica: ClinicaEmail) => DadosModelo[M],
): Promise<void> {
  if (!Deno.env.get('RESEND_API_KEY')) return;
  try {
    const clinica = await clinicaParaEmail(svc, clinicaId);
    if (!clinica) return;
    for (const admin of await adminsDaClinica(svc, clinicaId)) {
      await avisarPorEmail({ para: admin.email, modelo, dados: dados(admin, clinica), chave: `${chave}:${admin.id}` });
    }
  } catch (e) {
    console.error(`[email] ${modelo} (admins) falhou:`, e instanceof Error ? e.message : String(e));
  }
}
