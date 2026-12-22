import { t } from '@/i18n';
import { AppError } from './appError';

/**
 * Mensagens de erro humanas (item 2.15). As telas mostravam `e.message` cru,
 * como "new row violates row-level security policy", "JWT expired" ou
 * "Failed to fetch". `humanizeError` troca o erro conhecido por um texto do
 * app (PT/EN), deixa passar a mensagem que já é para pessoas (RAISE das
 * nossas funções do banco, erros que o próprio app lança) e usa o fallback
 * da tela para o resto.
 *
 * Não confundir com `humanizarChave` (utils/format.ts), que transforma nomes
 * técnicos de campos em rótulos.
 */
export type TipoErro =
  | 'offline'
  | 'sessao'
  | 'permissao'
  | 'duplicado'
  | 'emUso'
  | 'valorInvalido'
  | 'obrigatorio'
  | 'muitoLongo'
  | 'tempo'
  | 'limite'
  | 'login'
  | 'emailUsado'
  | 'emailNaoConfirmado'
  | 'emailInvalido'
  | 'senhaFraca'
  | 'captcha'
  | 'mesmaSenha'
  | 'codigo2fa'
  | 'humano'
  | 'tecnico';

type ErroLike = { message?: unknown; code?: unknown; status?: unknown; name?: unknown };

const CHAVE: Partial<Record<TipoErro, string>> = {
  offline: 'erro.offline',
  sessao: 'erro.sessao',
  permissao: 'erro.permissao',
  duplicado: 'erro.duplicado',
  emUso: 'erro.emUso',
  valorInvalido: 'erro.valorInvalido',
  obrigatorio: 'erro.obrigatorio',
  muitoLongo: 'erro.muitoLongo',
  tempo: 'erro.tempo',
  limite: 'erro.limite',
  login: 'erro.login',
  emailUsado: 'erro.emailUsado',
  emailNaoConfirmado: 'erro.emailNaoConfirmado',
  emailInvalido: 'erro.emailInvalido',
  senhaFraca: 'erro.senhaFraca',
  captcha: 'erro.captcha',
  mesmaSenha: 'senha.mustDifferPrev',
  codigo2fa: 'erro.codigo2fa',
};

// Sinais de mensagem feita para desenvolvedor, não para quem usa o app.
const TECNICO =
  /\b(relation|column|syntax|constraint|violates|function\s+\S+\(|undefined|null value|JSON|PGRST|schema|uuid|operator|cannot read|is not a function|unexpected token|stack|fetch|edge function|non-2xx|status code)\b|[{}<>]|^\w*Error\b/i;

/**
 * Mensagem, código, status e nome de um erro qualquer (vazios se não houver).
 * No `AppError` dos repositórios, o nome é o do erro original (`origem`).
 */
export function lerErro(e: unknown): { msg: string; code: string; status: number; name: string } {
  if (!e || typeof e !== 'object') return { msg: '', code: '', status: 0, name: '' };
  const x = e as ErroLike;
  const name = e instanceof AppError ? e.origem : typeof x.name === 'string' ? x.name : '';
  return {
    msg: typeof x.message === 'string' ? x.message : '',
    code: x.code != null ? String(x.code) : '',
    status: Number(x.status ?? 0) || 0,
    name,
  };
}

/** Classifica o erro (exportado para teste e para quem precisa ramificar). */
export function tipoDoErro(e: unknown): TipoErro {
  const { msg, code, status, name } = lerErro(e);
  const m = msg.toLowerCase();

  // Rede
  if (
    name === 'FunctionsFetchError' ||
    /failed to fetch|load failed|networkerror|network request failed|err_internet_disconnected|failed to send a request/.test(m)
  ) {
    return 'offline';
  }

  // Auth do Supabase (cadastro e login, item 2.16)
  if (m.includes('invalid login credentials')) return 'login';
  if (m.includes('user already registered') || m.includes('already been registered')) return 'emailUsado';
  if (m.includes('email not confirmed')) return 'emailNaoConfirmado';
  if (m.includes('unable to validate email address') || m.includes('email address is invalid')) return 'emailInvalido';
  // Antes de senhaFraca: "New password should be different..." também tem "password should be".
  if (code === 'same_password' || m.includes('different from the old password')) return 'mesmaSenha';
  if (m.includes('password should be') || code === 'weak_password') return 'senhaFraca';
  // Código do app autenticador errado ou vencido (verificação em duas etapas).
  if (code.startsWith('mfa_verification') || code === 'mfa_challenge_expired' || m.includes('invalid totp')) {
    return 'codigo2fa';
  }
  if (code === 'captcha_failed' || m.includes('captcha')) return 'captcha';
  if (status === 429 || m.includes('rate limit') || m.includes('for security purposes, you can only request')) {
    return 'limite';
  }

  // Sessão
  if (
    status === 401 ||
    code === 'PGRST301' ||
    name === 'AuthSessionMissingError' ||
    /jwt expired|invalid jwt|refresh token|session (missing|not found|expired)|auth session missing/.test(m)
  ) {
    return 'sessao';
  }

  // Permissão (RLS)
  if (status === 403 || code === '42501' || m.includes('row-level security') || m.includes('permission denied')) {
    return 'permissao';
  }

  // RAISE das nossas funções com código de restrição (ex.: o cupom recusado
  // vem como check_violation): o texto é do app (public.msg), não do Postgres.
  if ((code === '23514' || code === '23505') && msg.trim() && !TECNICO.test(msg) && !/duplicate key/i.test(msg)) {
    return 'humano';
  }

  // Postgres
  if (code === '23505') return 'duplicado';
  if (code === '23503') return 'emUso';
  if (code === '23514' || code === '22P02' || code === '22003' || code === '22007' || code === '22008') {
    return 'valorInvalido';
  }
  if (code === '23502') return 'obrigatorio';
  if (code === '22001') return 'muitoLongo';
  if (code === '57014') return 'tempo';

  // RAISE EXCEPTION das nossas funções: o texto já é para pessoas.
  if (code === 'P0001' && msg.trim()) return 'humano';

  if (!msg.trim() || code.startsWith('PGRST') || TECNICO.test(msg)) return 'tecnico';
  return 'humano';
}

/**
 * Texto para mostrar ao usuário. `fallback` é a mensagem da tela (ex.:
 * "Não foi possível salvar"); sem ele, usa um genérico.
 */
export function humanizeError(e: unknown, fallback?: string): string {
  const tipo = tipoDoErro(e);
  if (tipo === 'humano') return lerErro(e).msg.trim();
  if (tipo === 'tecnico') return fallback || t('erro.generico');
  if (tipo === 'senhaFraca') {
    // "Password should be at least 8 characters": usa o mínimo informado.
    const n = /at least (\d+)/i.exec(lerErro(e).msg)?.[1] ?? '6';
    return t('erro.senhaFraca', { n });
  }
  return t(CHAVE[tipo]!);
}
