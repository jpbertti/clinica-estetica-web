// Cliente Supabase falso para testar os repositórios (src/repositories).
// Aceita qualquer cadeia do query builder (select/eq/gte/order/...): cada
// consulta guarda os métodos chamados e, quando é aguardada, pede a resposta
// ao `responder` do teste, que pode olhar a tabela e os filtros.
//
// Uso:
//   vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
//   sb.responder((c) => (c.alvo === 'agendamentos' ? { data: [...] } : undefined));
//
// Alvos: 'tabela', 'rpc:nome', 'storage:bucket', 'fn:nome', 'auth:metodo'.

export type Chamada = { m: string; a: unknown[] };
export type Consulta = { alvo: string; chamadas: Chamada[] };
export type Resposta = { data?: unknown; error?: unknown; count?: number | null };
type Responder = (c: Consulta) => Resposta | undefined;

const consultas: Consulta[] = [];
let responder: Responder = () => undefined;

function consulta(alvo: string, primeira?: Chamada): any {
  const c: Consulta = { alvo, chamadas: primeira ? [primeira] : [] };
  consultas.push(c);
  const proxy: any = new Proxy(
    {},
    {
      get(_, prop) {
        if (prop === 'then') {
          return (ok: (r: unknown) => unknown, falhou?: (e: unknown) => unknown) =>
            Promise.resolve()
              .then(() => {
                const r = responder(c) ?? {};
                return { data: r.data ?? null, error: r.error ?? null, count: r.count ?? null };
              })
              .then(ok, falhou);
        }
        return (...a: unknown[]) => {
          c.chamadas.push({ m: String(prop), a });
          return proxy;
        };
      },
    },
  );
  return proxy;
}

const metodos = (prefixo: string) =>
  new Proxy({}, { get: (_, m) => (...a: unknown[]) => consulta(`${prefixo}:${String(m)}`, { m: String(m), a }) });

export const sb = {
  cliente: {
    from: (t: string) => consulta(t),
    rpc: (nome: string, args?: unknown) => consulta(`rpc:${nome}`, { m: 'rpc', a: [args] }),
    storage: { from: (b: string) => consulta(`storage:${b}`) },
    functions: { invoke: (nome: string, opts?: unknown) => consulta(`fn:${nome}`, { m: 'invoke', a: [opts] }) },
    auth: metodos('auth'),
  },
  consultas,
  responder(fn: Responder | Record<string, Resposta | ((c: Consulta) => Resposta | undefined)>) {
    responder =
      typeof fn === 'function'
        ? fn
        : (c) => {
            const r = fn[c.alvo];
            return typeof r === 'function' ? r(c) : r;
          };
  },
  limpar() {
    consultas.length = 0;
    responder = () => undefined;
  },
  /** Consultas feitas a um alvo. */
  de(alvo: string): Consulta[] {
    return consultas.filter((c) => c.alvo === alvo);
  },
};

/** A consulta chamou `m` com estes argumentos (iguais por JSON)? */
export function chamou(c: Consulta | undefined, m: string, ...a: unknown[]): boolean {
  return !!c?.chamadas.some((x) => x.m === m && JSON.stringify(x.a.slice(0, a.length)) === JSON.stringify(a));
}

/** Valor passado em `.eq(campo, valor)` (o primeiro). */
export function eq(c: Consulta | undefined, campo: string): unknown {
  return c?.chamadas.find((x) => x.m === 'eq' && x.a[0] === campo)?.a[1];
}

/** Argumento de um método (ex.: o objeto de `.insert(...)`). */
export function arg(c: Consulta | undefined, m: string, i = 0): any {
  return c?.chamadas.find((x) => x.m === m)?.a[i];
}
