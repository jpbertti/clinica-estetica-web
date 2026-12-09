import { describe, expect, it } from 'vitest';
import { ambienteDoApp, versaoDoApp } from './env';

// Item 8.4b: os erros precisam chegar ao Sentry com o ambiente certo e o
// commit do deploy. Na Vercel, o build recebe VITE_VERCEL_ENV e
// VITE_VERCEL_GIT_COMMIT_SHA; o MODE do Vite é 'production' até nos previews.
describe('ambienteDoApp', () => {
  it('VITE_APP_ENV manda sobre o resto', () => {
    expect(ambienteDoApp({ VITE_APP_ENV: 'staging', VITE_VERCEL_ENV: 'production', MODE: 'production' })).toBe('staging');
  });

  it('na Vercel usa o ambiente do deploy: preview não vira produção', () => {
    expect(ambienteDoApp({ VITE_VERCEL_ENV: 'preview', MODE: 'production' })).toBe('preview');
    expect(ambienteDoApp({ VITE_VERCEL_ENV: 'production', MODE: 'production' })).toBe('production');
  });

  it('fora da Vercel cai no MODE do Vite e, sem nada, em development', () => {
    expect(ambienteDoApp({ MODE: 'test' })).toBe('test');
    expect(ambienteDoApp({})).toBe('development');
  });
});

describe('versaoDoApp', () => {
  it('VITE_APP_VERSION manda sobre o commit', () => {
    expect(versaoDoApp({ VITE_APP_VERSION: '1.2.3', VITE_VERCEL_GIT_COMMIT_SHA: 'abcdef1234567890' })).toBe('1.2.3');
  });

  it('na Vercel usa os 7 primeiros caracteres do commit', () => {
    expect(versaoDoApp({ VITE_VERCEL_GIT_COMMIT_SHA: '8841227abcdef0123456789' })).toBe('8841227');
  });

  it('sem nenhum dos dois fica sem versão', () => {
    expect(versaoDoApp({})).toBeUndefined();
    expect(versaoDoApp({ VITE_VERCEL_GIT_COMMIT_SHA: '' })).toBeUndefined();
  });
});
