// Verificação em duas etapas (2FA) nas Edge Functions. Sem Deno nem import
// remoto, para os testes (vitest) importarem direto.
//
// Quem ativou o 2FA só conta como logado com a sessão verificada (aal2). As
// funções que usam o service_role conferem a permissão por conta própria, sem
// passar pelas funções do banco que já exigem o 2FA (mfa_ok); por isso a
// mesma regra vale aqui.

/** Nível de verificação (`aal1`, `aal2`) do JWT; null se não der para ler. */
export function aalDoToken(authorization: string | null | undefined): string | null {
  const parte = authorization?.replace(/^Bearer\s+/i, '').split('.')[1];
  if (!parte) return null;
  try {
    const b64 = parte.replace(/-/g, '+').replace(/_/g, '/');
    const json: unknown = JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '=')));
    const aal = (json as { aal?: unknown })?.aal;
    return typeof aal === 'string' ? aal : null;
  } catch {
    return null;
  }
}

type ComFatores = { factors?: Array<{ status?: string }> | null } | null | undefined;

/**
 * A pessoa ativou o 2FA e o token é só da senha? O token já foi validado pelo
 * Auth (getUser), então o `aal` dele é confiável.
 */
export function segundoFatorPendente(user: ComFatores, authorization: string | null | undefined): boolean {
  const temFator = !!user?.factors?.some((f) => f.status === 'verified');
  return temFator && aalDoToken(authorization) !== 'aal2';
}

/** O usuário da requisição, ou null se não houver ou se faltar o 2FA. */
export function usuarioVerificado<U extends ComFatores>(user: U, authorization: string | null | undefined): U | null {
  if (!user || segundoFatorPendente(user, authorization)) return null;
  return user;
}
