// Links do Supabase Auth que vão nos e-mails do Lembrê (auditoria 12/12, V6).
// Sem Deno (testado em src/edge/emailDisparos.test.ts).
//
//   recovery: criar a senha. Para a conta criada pela clínica: abrir o link
//     confirma o e-mail e o Auth apaga a senha anterior; a pessoa cria a dela.
//   signup:   confirmar o e-mail do dono da clínica, mantendo a senha que ele
//     escolheu no cadastro.
// O link vale por tempo limitado e uma vez só; vencido, o "Esqueci a senha"
// manda outro (recovery).
import type { SupabaseClient } from '../tipos.ts';

export type PedidoLink =
  | { tipo: 'recovery'; email: string; destino: string }
  | { tipo: 'signup'; email: string; senha: string; destino: string };

/** O link do e-mail; null se o Auth recusar ou falhar (quem chama tem um caminho alternativo). */
export async function gerarLinkAuth(svc: SupabaseClient, pedido: PedidoLink): Promise<string | null> {
  const params =
    pedido.tipo === 'signup'
      ? { type: 'signup' as const, email: pedido.email, password: pedido.senha, options: { redirectTo: pedido.destino } }
      : { type: 'recovery' as const, email: pedido.email, options: { redirectTo: pedido.destino } };
  try {
    const { data, error } = await svc.auth.admin.generateLink(params);
    if (error) {
      console.error(`[linkAuth] ${pedido.tipo}: ${error.message}`);
      return null;
    }
    return data?.properties?.action_link ?? null;
  } catch (e) {
    console.error(`[linkAuth] ${pedido.tipo}:`, e instanceof Error ? e.message : String(e));
    return null;
  }
}
