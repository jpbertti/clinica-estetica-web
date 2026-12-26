// Troca de senha (auditoria de segurança, PR 3): confere a senha atual entrando
// de novo com ela (com o CAPTCHA) e só então grava a nova.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { sb } from '@/test/supabaseMock';
import { useAuth } from './auth';

beforeEach(() => {
  sb.limpar();
  useAuth.setState({ userEmail: 'ana@x.com' } as never);
});

describe('changePassword', () => {
  it('entra com a senha atual e o CAPTCHA, depois grava a nova', async () => {
    await useAuth.getState().changePassword('velha123', 'nova12345', 'tk');
    expect(sb.de('auth:signInWithPassword')[0].chamadas[0].a[0]).toEqual({
      email: 'ana@x.com',
      password: 'velha123',
      options: { captchaToken: 'tk' },
    });
    expect(sb.de('auth:updateUser')[0].chamadas[0].a[0]).toEqual({ password: 'nova12345' });
  });

  it('senha atual errada: avisa e não troca', async () => {
    sb.responder({ 'auth:signInWithPassword': { error: { message: 'Invalid login credentials', status: 400 } } });
    await expect(useAuth.getState().changePassword('errada', 'nova12345')).rejects.toThrow('Senha atual incorreta');
    expect(sb.de('auth:updateUser')).toHaveLength(0);
  });

  it('CAPTCHA recusado não vira "senha atual incorreta"', async () => {
    sb.responder({
      'auth:signInWithPassword': { error: { message: 'captcha protection: request disallowed', code: 'captcha_failed', status: 400 } },
    });
    await expect(useAuth.getState().changePassword('velha123', 'nova12345')).rejects.toMatchObject({ code: 'captcha_failed' });
    expect(sb.de('auth:updateUser')).toHaveLength(0);
  });
});

describe('login, cadastro e recuperação levam o token do CAPTCHA', () => {
  it('cadastro e recuperação', async () => {
    await useAuth.getState().register({ nome: 'Ana', email: 'ana@x.com', password: 'segredo12', aceiteTermos: '2026-12-05', captchaToken: 'tk' });
    expect(sb.de('auth:signUp')[0].chamadas[0].a[0]).toMatchObject({
      options: { captchaToken: 'tk', data: { aceite_termos: '2026-12-05' } },
    });
    await useAuth.getState().requestPasswordRecovery('ana@x.com', 'tk2');
    expect(sb.de('auth:resetPasswordForEmail')[0].chamadas[0].a[1]).toMatchObject({ captchaToken: 'tk2' });
  });

  it('login', async () => {
    sb.responder({ 'auth:signInWithPassword': { error: { message: 'Invalid login credentials', status: 400 } } });
    await expect(useAuth.getState().login('ana@x.com', 'x', 'tk3')).rejects.toBeTruthy();
    expect(sb.de('auth:signInWithPassword')[0].chamadas[0].a[0]).toMatchObject({ options: { captchaToken: 'tk3' } });
  });
});
