import { supabase } from '@/lib/supabase';
import { AppError } from '@/lib/appError';
import { t } from '@/i18n';

/**
 * Verificação em duas etapas (2FA) por app autenticador (TOTP): Google
 * Authenticator, ou outro como Authy e 1Password. É sempre opcional.
 *
 * Quem ativa precisa do código de 6 dígitos depois da senha. O banco
 * (mfa_ok) e as Edge Functions só dão acesso de equipe com a sessão
 * verificada (aal2).
 */

/** Nome que aparece no app autenticador. */
const EMISSOR = 'Lembrê';

export interface Cadastro2fa {
  factorId: string;
  /** QR code em SVG (data URL) para escanear no app. */
  qrCode: string;
  /** Chave para digitar no app quando não der para escanear. */
  segredo: string;
}

/**
 * O supabase-js devolve o SVG cru depois de "data:image/svg+xml;utf-8,". Um "#"
 * no SVG (cor) corta a URL e a imagem não abre; codificar resolve.
 */
export function qrSeguro(qr: string): string {
  const PREFIXO = 'data:image/svg+xml;utf-8,';
  if (!qr.startsWith(PREFIXO)) return qr;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.slice(PREFIXO.length))}`;
}

function falhou(error: unknown): never {
  throw AppError.de(error);
}

/** Id do fator TOTP já confirmado; null se o 2FA está desligado. */
export async function fatorAtivo(): Promise<string | null> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) falhou(error);
  return data?.totp.find((f) => f.status === 'verified')?.id ?? null;
}

/** O login parou na senha e falta o código? */
export async function precisaCodigo(): Promise<boolean> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) falhou(error);
  return data?.currentLevel === 'aal1' && data?.nextLevel === 'aal2';
}

/**
 * Começa a ativação: gera o QR code. Apaga antes um cadastro que ficou pela
 * metade (sem código confirmado), senão o Supabase recusa um novo.
 */
export async function iniciarCadastro(): Promise<Cadastro2fa> {
  const { data: lista, error: erroLista } = await supabase.auth.mfa.listFactors();
  if (erroLista) falhou(erroLista);
  for (const f of lista?.all ?? []) {
    if (f.factor_type === 'totp' && f.status !== 'verified') {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: f.id });
      if (error) falhou(error);
    }
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    issuer: EMISSOR,
    friendlyName: 'App autenticador',
  });
  if (error || !data) falhou(error);
  return { factorId: data.id, qrCode: qrSeguro(data.totp.qr_code), segredo: data.totp.secret };
}

/** Confere o primeiro código do app e liga o 2FA. A sessão já fica verificada (aal2). */
export async function confirmarCadastro(factorId: string, codigo: string): Promise<void> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: codigo.trim() });
  if (error) falhou(error);
}

/** Confere o código no login e passa a sessão para verificada (aal2). */
export async function verificarCodigo(codigo: string): Promise<void> {
  const factorId = await fatorAtivo();
  if (!factorId) throw new AppError(t('erro.semDoisFatores'));
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: codigo.trim() });
  if (error) falhou(error);
}

/** Desliga o 2FA. O Supabase só permite com a sessão verificada (aal2). */
export async function desativar(factorId: string): Promise<void> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) falhou(error);
}

/** Código de 6 dígitos (aceita espaço no meio, como o app mostra). */
export function codigoValido(codigo: string): boolean {
  return /^\d{6}$/.test(codigo.replace(/\s/g, ''));
}
