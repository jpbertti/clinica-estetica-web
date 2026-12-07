// 7.5: erro único dos repositórios (AppError + unwrap), localStorage que não lança
// e as guardas de que `if (error) throw error` e `catch {}` vazio não voltam.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { AppError, unwrap } from './appError';
import { apagarLocal, apagarSessao, gravarLocal, gravarSessao, lerLocal, lerSessao } from './armazenamento';
import { humanizeError, tipoDoErro } from './errors';

describe('AppError', () => {
  it('erro do Supabase (objeto simples) vira Error de verdade, com tudo guardado', () => {
    const bruto = { message: 'duplicate key value', code: '23505', details: 'Key (slug)=(x)', hint: 'troque', name: 'PostgrestError' };
    const e = AppError.de(bruto);
    expect(e).toBeInstanceOf(Error);
    expect(e.stack).toBeTruthy();
    expect(e).toMatchObject({ name: 'AppError', message: 'duplicate key value', code: '23505', details: 'Key (slug)=(x)', hint: 'troque', origem: 'PostgrestError' });
    expect(e.cause).toBe(bruto);
  });

  it('status do Auth vira número; AppError não é embrulhado de novo; texto vira mensagem', () => {
    expect(AppError.de({ message: 'x', status: '429' }).status).toBe(429);
    const e = new AppError('já', { code: 'c' });
    expect(AppError.de(e)).toBe(e);
    expect(AppError.de('falhou').message).toBe('falhou');
    expect(AppError.de(null).message).toBe('');
  });

  it('a classificação para a tela continua a mesma do erro original', () => {
    const casos: [object, ReturnType<typeof tipoDoErro>][] = [
      [{ message: 'duplicate key', code: '23505' }, 'duplicado'],
      [{ message: 'new row violates row-level security policy', code: '42501' }, 'permissao'],
      [{ message: 'Failed to send a request to the Edge Function', name: 'FunctionsFetchError' }, 'offline'],
      [{ message: 'Auth session missing!', name: 'AuthSessionMissingError' }, 'sessao'],
      [{ message: 'Horário já ocupado.', code: 'P0001' }, 'humano'],
    ];
    for (const [bruto, tipo] of casos) {
      expect(tipoDoErro(AppError.de(bruto)), JSON.stringify(bruto)).toBe(tipo);
      expect(tipoDoErro(AppError.de(bruto))).toBe(tipoDoErro(bruto));
    }
    expect(humanizeError(AppError.de({ message: 'Horário já ocupado.', code: 'P0001' }))).toBe('Horário já ocupado.');
  });
});

describe('unwrap', () => {
  it('devolve o data da resposta', async () => {
    await expect(unwrap(Promise.resolve({ data: [1, 2], error: null }))).resolves.toEqual([1, 2]);
    await expect(unwrap(Promise.resolve({ data: null, error: null }))).resolves.toBeNull();
  });

  it('com erro, lança AppError com mensagem e código', async () => {
    const r = unwrap(Promise.resolve({ data: null, error: { message: 'permission denied', code: '42501' } }));
    await expect(r).rejects.toBeInstanceOf(AppError);
    await expect(unwrap(Promise.resolve({ data: null, error: { message: 'permission denied', code: '42501' } }))).rejects.toMatchObject({
      message: 'permission denied',
      code: '42501',
    });
  });
});

describe('localStorage e sessionStorage que não lançam', () => {
  // O jsdom do Vitest não traz storage: instala um em memória (ou um que lança).
  const instalar = (nome: 'localStorage' | 'sessionStorage', valor: unknown) =>
    Object.defineProperty(window, nome, { configurable: true, get: () => valor });
  const emMemoria = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    };
  };
  const bloqueado = () => {
    const lanca = () => {
      throw new DOMException('bloqueado', 'SecurityError');
    };
    return { getItem: lanca, setItem: lanca, removeItem: lanca };
  };
  afterEach(() => vi.restoreAllMocks());

  it('funciona normalmente quando o navegador deixa', () => {
    instalar('localStorage', emMemoria());
    instalar('sessionStorage', emMemoria());
    expect(gravarLocal('t-chave', 'v')).toBe(true);
    expect(lerLocal('t-chave')).toBe('v');
    expect(apagarLocal('t-chave')).toBe(true);
    expect(lerLocal('t-chave')).toBeNull();
    expect(gravarSessao('s', '1')).toBe(true);
    expect(lerSessao('s')).toBe('1');
    expect(lerLocal('s')).toBeNull();
    expect(apagarSessao('s')).toBe(true);
  });

  it('navegador bloqueado: ler dá null e gravar/apagar dão false, sem lançar', () => {
    instalar('localStorage', bloqueado());
    instalar('sessionStorage', bloqueado());
    expect(lerLocal('x')).toBeNull();
    expect(gravarLocal('x', '1')).toBe(false);
    expect(apagarLocal('x')).toBe(false);
    expect(lerSessao('x')).toBeNull();
    expect(gravarSessao('x', '1')).toBe(false);
    expect(apagarSessao('x')).toBe(false);
  });
});

describe('guardas', () => {
  const SRC = path.resolve(__dirname, '..');
  const arquivos = (dir: string): string[] =>
    readdirSync(dir).flatMap((nome) => {
      const p = path.join(dir, nome);
      if (statSync(p).isDirectory()) return arquivos(p);
      return /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p) && !p.includes(`${path.sep}test${path.sep}`) ? [p] : [];
    });
  const rel = (p: string) => path.relative(SRC, p).split(path.sep).join('/');

  it('o app todo usa unwrap(): nada de `if (error) throw error`', () => {
    const com = arquivos(SRC)
      .filter((f) => !f.endsWith(`${path.sep}appError.ts`))
      .filter((f) => /if \(error\) throw error\b/.test(readFileSync(f, 'utf-8')));
    expect(com.map(rel), 'Troque por `const data = await unwrap(consulta)` ou `throw AppError.de(error)`.').toEqual([]);
  });

  it('páginas e componentes não falam com o banco: a consulta fica no repositório', () => {
    const com = ['pages', 'components']
      .flatMap((d) => arquivos(path.join(SRC, d)))
      .filter((f) => /from '@\/lib\/supabase'/.test(readFileSync(f, 'utf-8')));
    expect(com.map(rel), 'Mova a consulta para um repositório em src/repositories.').toEqual([]);
  });

  /** Catch vazio de propósito: não é falha a registrar. Só pode encolher. */
  const CATCH_VAZIO_PERMITIDO: Record<string, number> = {
    'components/agenda/ReagendarModal.tsx': 1, // quem chama já mostra o erro; o modal só continua aberto
    'i18n/index.ts': 1, // sem DOM (render no servidor/teste)
    'lib/analytics.ts': 2, // PostHog de terceiro: sair e ouvir flags são de melhor esforço
    'lib/vitais.ts': 1, // navegador sem esse tipo de medida
  };

  it('nenhum catch vazio: trate, avise na tela ou registre com captureError', () => {
    const vazio = /catch(\s*\([^)]*\))?\s*\{\s*(\/\*[^*]*\*\/\s*|\/\/[^\n]*\n\s*)*\}/g;
    const achado = Object.fromEntries(
      arquivos(SRC)
        .map((f) => [rel(f), (readFileSync(f, 'utf-8').match(vazio) ?? []).length] as const)
        .filter(([, n]) => n > 0),
    );
    expect(
      achado,
      'Falha que não pode travar o fluxo: captureError(e, { onde }). Storage: lerLocal/gravarLocal/lerSessao... de lib/armazenamento.',
    ).toEqual(CATCH_VAZIO_PERMITIDO);
  });
});
