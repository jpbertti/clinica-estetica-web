/**
 * Erro único dos repositórios (item 7.5). O Supabase devolve o erro como objeto
 * simples (`{ message, code, details, hint }`), sem stack: lançado assim, o Sentry
 * não agrupa nem mostra de onde veio. `AppError` é um `Error` de verdade que guarda
 * o que o `humanizeError` usa (mensagem, código, status) e o erro original em `cause`.
 *
 * `unwrap()` troca o par `const { data, error } = await q; if (error) throw error;`
 * por `const data = await unwrap(q)`.
 */
export class AppError extends Error {
  /** Código do Postgres (`23505`), do PostgREST (`PGRST116`) ou do Auth (`weak_password`). */
  readonly code: string;
  /** Status HTTP, quando o erro traz um (Auth, Storage). */
  readonly status: number;
  readonly details: string;
  readonly hint: string;
  /** Nome do erro original (`FunctionsFetchError`, `AuthApiError`...), para classificar. */
  readonly origem: string;

  constructor(
    message: string,
    opts: { code?: string; status?: number; details?: string; hint?: string; origem?: string; cause?: unknown } = {},
  ) {
    super(message, opts.cause !== undefined ? { cause: opts.cause } : undefined);
    this.name = 'AppError';
    this.code = opts.code ?? '';
    this.status = opts.status ?? 0;
    this.details = opts.details ?? '';
    this.hint = opts.hint ?? '';
    this.origem = opts.origem ?? '';
  }

  /** Converte qualquer erro (objeto do Supabase, Error, texto) num AppError. */
  static de(e: unknown): AppError {
    if (e instanceof AppError) return e;
    if (!e || typeof e !== 'object') return new AppError(typeof e === 'string' ? e : '', { cause: e });
    const x = e as { message?: unknown; code?: unknown; status?: unknown; details?: unknown; hint?: unknown; name?: unknown };
    const texto = (v: unknown) => (typeof v === 'string' ? v : '');
    return new AppError(texto(x.message), {
      code: x.code != null ? String(x.code) : '',
      status: Number(x.status ?? 0) || 0,
      details: texto(x.details),
      hint: texto(x.hint),
      origem: texto(x.name),
      cause: e,
    });
  }
}

type Resposta = { data: unknown; error: unknown };
/** O `data` do lado de sucesso da resposta do Supabase (onde `error` é null). */
type DadosDe<R> = R extends { error: null; data: infer D } ? D : never;

/** Espera a consulta e devolve o `data`; com erro, lança um `AppError`. */
export async function unwrap<R extends Resposta>(consulta: PromiseLike<R>): Promise<DadosDe<R>> {
  const r = await consulta;
  if (r.error) throw AppError.de(r.error);
  return r.data as DadosDe<R>;
}
