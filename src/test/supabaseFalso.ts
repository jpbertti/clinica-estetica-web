// Supabase falso, em memória, para testar as Edge Functions (handler.ts) sem
// banco. Cobre o que elas usam: from().select/insert/upsert/update/delete com
// eq/in (update devolve as linhas mudadas, como com .select()),
// maybeSingle/single, e rpc(). Guarda cada escrita e cada rpc para o teste
// conferir.

type Linha = Record<string, any>;
type Erro = { code?: string; message: string } | null;
type Resultado = { data: any; error: Erro };

export type Opcoes = {
  /** Resposta de cada rpc pelo nome (função dos argumentos). */
  rpc?: Record<string, (args: any) => Resultado>;
  /** Erro forçado num insert (ex.: 23505 do índice único). */
  erroInsert?: (tabela: string, linha: Linha) => Erro;
};

export type Escrita =
  | { op: 'insert'; tabela: string; linha: Linha }
  | { op: 'upsert'; tabela: string; linha: Linha }
  | { op: 'update'; tabela: string; valores: Linha; ids: unknown[] }
  | { op: 'delete'; tabela: string; ids: unknown[] };

let seq = 0;

export function supabaseFalso(tabelas: Record<string, Linha[]> = {}, opcoes: Opcoes = {}) {
  const escritas: Escrita[] = [];
  const rpcs: Array<{ nome: string; args: any }> = [];

  function linhas(tabela: string): Linha[] {
    return (tabelas[tabela] ??= []);
  }

  class Consulta {
    private filtros: Array<(l: Linha) => boolean> = [];
    private op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
    private valores: Linha | null = null;
    private lista: Linha[] = [];
    private conflito: { coluna: string; ignorar: boolean } | null = null;

    constructor(private tabela: string) {}

    select() {
      return this;
    }
    insert(v: Linha | Linha[]) {
      this.op = 'insert';
      this.lista = Array.isArray(v) ? v : [v];
      this.valores = this.lista[0];
      return this;
    }
    /** Upsert pela coluna de onConflict: troca a linha que já existe ou insere. */
    upsert(v: Linha, o: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
      this.op = 'upsert';
      this.valores = v;
      this.conflito = { coluna: o.onConflict ?? 'id', ignorar: o.ignoreDuplicates === true };
      return this;
    }
    update(v: Linha) {
      this.op = 'update';
      this.valores = v;
      return this;
    }
    delete() {
      this.op = 'delete';
      return this;
    }
    eq(c: string, v: unknown) {
      this.filtros.push((l) => l[c] === v);
      return this;
    }
    in(c: string, vs: unknown[]) {
      this.filtros.push((l) => vs.includes(l[c]));
      return this;
    }
    maybeSingle() {
      return Promise.resolve(this.executar('um'));
    }
    single() {
      const r = this.executar('um');
      return Promise.resolve(r.data == null && !r.error ? { data: null, error: { message: 'no rows' } } : r);
    }
    then<T>(ok: (r: Resultado) => T, falhou?: (e: unknown) => T) {
      return Promise.resolve(this.executar('varios')).then(ok, falhou);
    }

    private achadas(): Linha[] {
      return linhas(this.tabela).filter((l) => this.filtros.every((f) => f(l)));
    }

    private executar(modo: 'um' | 'varios'): Resultado {
      if (this.op === 'insert') {
        for (const v of this.lista) {
          const erro = opcoes.erroInsert?.(this.tabela, v) ?? null;
          if (erro) return { data: null, error: erro };
        }
        const novas = this.lista.map((v) => ({ id: `id-${++seq}`, ...v }));
        for (const nova of novas) {
          linhas(this.tabela).push(nova);
          escritas.push({ op: 'insert', tabela: this.tabela, linha: nova });
        }
        return { data: modo === 'um' ? novas[0] : novas, error: null };
      }
      if (this.op === 'upsert') {
        const { coluna, ignorar } = this.conflito!;
        const existente = linhas(this.tabela).find((l) => l[coluna] === this.valores![coluna]);
        if (existente && ignorar) return { data: null, error: null };
        const linha = existente ? Object.assign(existente, this.valores) : { id: `id-${++seq}`, ...this.valores };
        if (!existente) linhas(this.tabela).push(linha);
        escritas.push({ op: 'upsert', tabela: this.tabela, linha: { ...linha } });
        return { data: modo === 'um' ? linha : [linha], error: null };
      }
      if (this.op === 'update') {
        const alvo = this.achadas();
        alvo.forEach((l) => Object.assign(l, this.valores));
        escritas.push({ op: 'update', tabela: this.tabela, valores: this.valores!, ids: alvo.map((l) => l.id) });
        // Como o update(...).select() do Supabase: devolve as linhas mudadas.
        return { data: modo === 'um' ? (alvo[0] ?? null) : alvo, error: null };
      }
      if (this.op === 'delete') {
        const alvo = this.achadas();
        tabelas[this.tabela] = linhas(this.tabela).filter((l) => !alvo.includes(l));
        escritas.push({ op: 'delete', tabela: this.tabela, ids: alvo.map((l) => l.id ?? l.evento_id) });
        return { data: null, error: null };
      }
      const achadas = this.achadas();
      return { data: modo === 'um' ? (achadas[0] ?? null) : achadas, error: null };
    }
  }

  function rpc(nome: string, args: any) {
    rpcs.push({ nome, args });
    const r = opcoes.rpc?.[nome]?.(args) ?? { data: null, error: null };
    return {
      maybeSingle: () => Promise.resolve(r),
      then: <T>(ok: (x: Resultado) => T, falhou?: (e: unknown) => T) => Promise.resolve(r).then(ok, falhou),
    };
  }

  return {
    svc: { from: (t: string) => new Consulta(t), rpc },
    tabelas,
    escritas,
    rpcs,
  };
}
