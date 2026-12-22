// Fase 2, item 2.15 (Banca 28/11, C6; S11): mensagens de erro humanas.
// As telas mostravam `e.message` cru: "new row violates row-level security
// policy", "JWT expired", "Failed to fetch", "duplicate key value violates
// unique constraint". Agora passam por humanizeError().
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ptBR } from '@/i18n/completo';
import enUS from '@/i18n/en-US';

// t() lê o idioma de `idioma.atual` (o store real precisa de localStorage).
const idioma = vi.hoisted(() => ({ atual: 'pt-BR' }));
vi.mock('@/i18n', async () => {
  const { ptBR: pt } = await import('@/i18n/completo');
  const en = (await import('@/i18n/en-US')).default as Record<string, string>;
  return {
    t: (k: string, p?: Record<string, string | number>) =>
      ((idioma.atual === 'en-US' ? en[k] : pt[k]) ?? k).replace(/\{(\w+)\}/g, (m, x) => String(p?.[x] ?? m)),
  };
});

import { humanizeError, lerErro, tipoDoErro } from './errors';

const FALLBACK = 'Não foi possível salvar.';

afterEach(() => {
  idioma.atual = 'pt-BR';
});

describe('tipoDoErro', () => {
  it.each([
    [new TypeError('Failed to fetch'), 'offline'],
    [new TypeError('Load failed'), 'offline'],
    [{ name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' }, 'offline'],
    [{ message: 'NetworkError when attempting to fetch resource.' }, 'offline'],
    [{ message: 'JWT expired', code: 'PGRST301' }, 'sessao'],
    [{ status: 401, message: 'Unauthorized' }, 'sessao'],
    [{ name: 'AuthSessionMissingError', message: 'Auth session missing!' }, 'sessao'],
    [{ message: 'Invalid Refresh Token: Refresh Token Not Found' }, 'sessao'],
    [{ code: '42501', message: 'new row violates row-level security policy for table "x"' }, 'permissao'],
    [{ message: 'permission denied for table servicos' }, 'permissao'],
    [{ status: 403, message: 'Forbidden' }, 'permissao'],
    [{ code: '23505', message: 'duplicate key value violates unique constraint "x"' }, 'duplicado'],
    [{ code: '23503', message: 'update or delete on table "x" violates foreign key constraint' }, 'emUso'],
    [{ code: '23514', message: 'new row violates check constraint "chk_x"' }, 'valorInvalido'],
    [{ code: '22P02', message: 'invalid input syntax for type uuid: ""' }, 'valorInvalido'],
    [{ code: '23502', message: 'null value in column "nome" violates not-null constraint' }, 'obrigatorio'],
    [{ code: '22001', message: 'value too long for type character varying(120)' }, 'muitoLongo'],
    [{ code: '57014', message: 'canceling statement due to statement timeout' }, 'tempo'],
    [{ status: 429, message: 'Too Many Requests' }, 'limite'],
    [{ message: 'Invalid login credentials' }, 'login'],
    [{ message: 'User already registered' }, 'emailUsado'],
    [{ message: 'Email not confirmed' }, 'emailNaoConfirmado'],
    [{ message: 'Unable to validate email address: invalid format' }, 'emailInvalido'],
    [{ message: 'Password should be at least 6 characters.' }, 'senhaFraca'],
    [{ message: 'captcha protection: request disallowed (invalid-input-response)', code: 'captcha_failed', status: 400 }, 'captcha'],
    [{ message: 'New password should be different from the old password.', code: 'same_password', status: 422 }, 'mesmaSenha'],
    [{ message: 'Invalid TOTP code entered', code: 'mfa_verification_failed', status: 422 }, 'codigo2fa'],
    [{ message: 'Challenge has expired', code: 'mfa_challenge_expired', status: 422 }, 'codigo2fa'],
    [{ message: 'For security purposes, you can only request this after 42 seconds.' }, 'limite'],
    [{ message: 'Email rate limit exceeded' }, 'limite'],
    [{ code: 'P0001', message: 'Horário indisponível para este profissional.' }, 'humano'],
    [new Error('Use uma imagem JPG, PNG, WebP ou GIF de até 5 MB.'), 'humano'],
    [new Error('relation "public.x" does not exist'), 'tecnico'],
    [new Error("Cannot read properties of undefined (reading 'id')"), 'tecnico'],
    [{ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }, 'tecnico'],
    [null, 'tecnico'],
    ['texto solto', 'tecnico'],
  ])('%o → %s', (erro, tipo) => {
    expect(tipoDoErro(erro)).toBe(tipo);
  });
});

describe('humanizeError', () => {
  it('rede, sessão e permissão viram texto do app', () => {
    expect(humanizeError(new TypeError('Failed to fetch'), FALLBACK)).toBe(ptBR['erro.offline']);
    expect(humanizeError({ message: 'JWT expired' }, FALLBACK)).toBe(ptBR['erro.sessao']);
    expect(humanizeError({ code: '42501', message: 'row-level security' }, FALLBACK)).toBe(ptBR['erro.permissao']);
  });

  it('mensagem do nosso banco (RAISE) e do app passa como está', () => {
    expect(humanizeError({ code: 'P0001', message: 'Horário indisponível.' }, FALLBACK)).toBe('Horário indisponível.');
    expect(humanizeError(new Error('Informe o motivo.'), FALLBACK)).toBe('Informe o motivo.');
  });

  it('RAISE com código de restrição (check_violation, unique_violation) mostra o texto do banco', () => {
    expect(humanizeError({ code: '23514', message: 'Este cupom venceu.' }, FALLBACK)).toBe('Este cupom venceu.');
    expect(humanizeError({ code: '23505', message: 'Já existe um cupom com esse código.' }, FALLBACK)).toBe('Já existe um cupom com esse código.');
    // O texto do próprio Postgres continua virando o aviso do app.
    expect(humanizeError({ code: '23514', message: 'new row violates check constraint "chk_x"' }, FALLBACK)).toBe(ptBR['erro.valorInvalido']);
    expect(humanizeError({ code: '23505', message: 'duplicate key value violates unique constraint "x"' }, FALLBACK)).toBe(ptBR['erro.duplicado']);
  });

  it('mensagem técnica vira o fallback da tela', () => {
    expect(humanizeError(new Error('relation "x" does not exist'), FALLBACK)).toBe(FALLBACK);
    expect(humanizeError({ code: 'PGRST116', message: 'JSON object requested' }, FALLBACK)).toBe(FALLBACK);
    expect(humanizeError(undefined, FALLBACK)).toBe(FALLBACK);
  });

  it('senha fraca diz o mínimo pedido pelo Auth', () => {
    expect(humanizeError({ message: 'Password should be at least 8 characters.' })).toContain('8');
  });

  it('sem fallback usa o genérico', () => {
    expect(humanizeError(new Error('syntax error at or near "x"'))).toBe(ptBR['erro.generico']);
  });

  it('segue o idioma escolhido', () => {
    idioma.atual = 'en-US';
    expect(humanizeError(new TypeError('Failed to fetch'), FALLBACK)).toBe(
      (enUS as Record<string, string>)['erro.offline'],
    );
  });
});

describe('as telas não mostram mais e.message cru', () => {
  function arquivos(dir: string): string[] {
    return readdirSync(dir).flatMap((nome) => {
      const p = join(dir, nome);
      if (statSync(p).isDirectory()) return arquivos(p);
      return /\.tsx$/.test(nome) && !/\.test\.tsx$/.test(nome) ? [p] : [];
    });
  }
  it('nenhum toast/setError com `?.message ??` ou `+ e.message`', () => {
    const cru = /(toast\.error|set\w*Err\w*|showToast)\([^;\n]*\b(e|err|error|erro)\??\.message\b/;
    const achados = arquivos(join(process.cwd(), 'src'))
      .filter((f) => cru.test(readFileSync(f, 'utf8')))
      .map((f) => f.replace(process.cwd(), ''));
    expect(achados).toEqual([]);
  });
});

// Item 2.23 (Banca 28/11, C15): "Erro ao salvar avaliação: " + mensagem crua.
describe('avaliação mostra só a mensagem humana', () => {
  it('usa humanizeError com o texto da tela como fallback, sem concatenar', () => {
    const src = readFileSync(join(process.cwd(), 'src/pages/usuario/agenda/AvaliarAtendimentoPage.tsx'), 'utf8');
    expect(src).toMatch(/humanizeError\(e, t\('appCliente\.eval\.saveError'\)\)/);
    expect(src).not.toMatch(/t\('appCliente\.eval\.saveError'\) \+/);
    expect(ptBR['appCliente.eval.saveError']).not.toMatch(/:\s*$/);
  });
});

describe('lerErro', () => {
  it('lê mensagem e código de qualquer erro', () => {
    expect(lerErro({ message: 'x', code: 23505 })).toMatchObject({ msg: 'x', code: '23505' });
    expect(lerErro(new Error('falhou')).msg).toBe('falhou');
  });

  it('o que não é objeto vira vazio', () => {
    expect(lerErro(null)).toEqual({ msg: '', code: '', status: 0, name: '' });
    expect(lerErro('texto')).toEqual({ msg: '', code: '', status: 0, name: '' });
  });
});
