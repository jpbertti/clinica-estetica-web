// Funções chamadas pelo app com o JWT de quem está logado: monta os clientes,
// confere o usuário e lê o corpo antes de entregar para a regra.
import { createClient, type SupabaseClient, type User } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { fail, lerCorpo, preflight } from './http.ts';
import { usuarioVerificado } from './mfa.ts';

export interface Contexto<C extends object> {
  req: Request;
  /** Quem chamou (JWT válido). */
  user: User;
  /** Cliente com o JWT de quem chamou: a RLS vale. */
  asUser: SupabaseClient;
  /** Cliente service_role: ignora a RLS; use só depois de conferir a permissão. */
  svc: SupabaseClient;
  /** Corpo JSON; cada campo ainda precisa ser validado pela função. */
  corpo: Partial<C>;
}

/** Os dois clientes da requisição: o do usuário (RLS) e o service_role. */
export function clientes(req: Request): { asUser: SupabaseClient; svc: SupabaseClient } {
  const url = Deno.env.get('SUPABASE_URL')!;
  return {
    asUser: createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    }),
    svc: createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!),
  };
}

/**
 * POST autenticado: responde o preflight, recusa sem login (`unauthorized`) e
 * corpo inválido (`invalid_json`), e chama a regra com o contexto pronto.
 */
export function withAuth<C extends object>(
  regra: (ctx: Contexto<C>) => Promise<Response>,
): (req: Request) => Promise<Response> {
  return async (req) => {
    const cedo = preflight(req);
    if (cedo) return cedo;
    const { asUser, svc } = clientes(req);
    const { data } = await asUser.auth.getUser();
    // Quem ativou o 2FA e só mandou a senha (aal1) conta como sem login.
    const user = usuarioVerificado(data?.user, req.headers.get('Authorization'));
    if (!user) return fail('unauthorized');
    const corpo = await lerCorpo<C>(req);
    if (!corpo) return fail('invalid_json');
    return regra({ req, user, asUser, svc, corpo });
  };
}

/** O usuário é admin ativo da clínica? */
export async function ehAdminAtivo(svc: SupabaseClient, userId: string, clinicaId: string): Promise<boolean> {
  const { data } = await svc
    .from('profissional_clinicas')
    .select('id')
    .eq('profissional_id', userId)
    .eq('clinica_id', clinicaId)
    .eq('papel', 'admin')
    .eq('ativo', true)
    .maybeSingle();
  return !!data;
}
