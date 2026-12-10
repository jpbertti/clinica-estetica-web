// 2FA nas Edge Functions (_shared/mfa.ts): quem ativou o 2FA e mandou só a
// senha (token aal1) conta como sem login.
import { describe, expect, it } from 'vitest';
import { aalDoToken, segundoFatorPendente, usuarioVerificado } from '../../supabase/functions/_shared/mfa.ts';

const b64url = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (claims: object) => `Bearer ${b64url({ alg: 'HS256' })}.${b64url(claims)}.assinatura`;

const comFator = { id: 'u1', factors: [{ status: 'verified' }] };
const semFator = { id: 'u2', factors: [] };
const fatorPelaMetade = { id: 'u3', factors: [{ status: 'unverified' }] };

describe('aalDoToken', () => {
  it('lê o aal do JWT, com ou sem "Bearer"', () => {
    expect(aalDoToken(token({ sub: 'u1', aal: 'aal2' }))).toBe('aal2');
    expect(aalDoToken(token({ sub: 'u1', aal: 'aal1' }).replace('Bearer ', ''))).toBe('aal1');
  });

  it('token ausente, quebrado ou sem aal: null', () => {
    expect(aalDoToken(null)).toBeNull();
    expect(aalDoToken('')).toBeNull();
    expect(aalDoToken('Bearer nao-e-jwt')).toBeNull();
    expect(aalDoToken('Bearer a.%%%.c')).toBeNull();
    expect(aalDoToken(token({ sub: 'u1' }))).toBeNull();
  });
});

describe('segundoFatorPendente e usuarioVerificado', () => {
  it('com 2FA ativo e só a senha: pendente, e o usuário não passa', () => {
    const t = token({ aal: 'aal1' });
    expect(segundoFatorPendente(comFator, t)).toBe(true);
    expect(usuarioVerificado(comFator, t)).toBeNull();
  });

  it('com 2FA ativo e o código (aal2): passa', () => {
    const t = token({ aal: 'aal2' });
    expect(segundoFatorPendente(comFator, t)).toBe(false);
    expect(usuarioVerificado(comFator, t)).toBe(comFator);
  });

  it('sem 2FA, ou com cadastro pela metade: segue só com a senha', () => {
    const t = token({ aal: 'aal1' });
    expect(usuarioVerificado(semFator, t)).toBe(semFator);
    expect(usuarioVerificado(fatorPelaMetade, t)).toBe(fatorPelaMetade);
    const semCampo = { id: 'u4', factors: null };
    expect(usuarioVerificado(semCampo, t)).toBe(semCampo);
  });

  it('2FA ativo e token sem aal legível: não passa', () => {
    expect(usuarioVerificado(comFator, 'Bearer lixo')).toBeNull();
  });

  it('sem usuário: null', () => {
    expect(usuarioVerificado(null, token({ aal: 'aal2' }))).toBeNull();
  });
});
