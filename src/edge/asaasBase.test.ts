// Endereço da API do Asaas. O E2E do CI troca o sandbox por um Asaas falso
// (ASAAS_SANDBOX_URL_TESTE); a produção nunca muda.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { asaasBase } from '../../supabase/functions/_shared/asaas.ts';

const comVariavel = (valor: string | undefined) =>
  vi.stubGlobal('Deno', { env: { get: (k: string) => (k === 'ASAAS_SANDBOX_URL_TESTE' ? valor : undefined) } });

afterEach(() => vi.unstubAllGlobals());

describe('asaasBase', () => {
  it('sem a variável: produção e sandbox de verdade', () => {
    comVariavel(undefined);
    expect(asaasBase('producao')).toBe('https://api.asaas.com/v3');
    expect(asaasBase('sandbox')).toBe('https://sandbox.asaas.com/api/v3');
  });

  it('com a variável do teste: só o sandbox vai para o Asaas falso', () => {
    comVariavel('http://host.docker.internal:4010');
    expect(asaasBase('sandbox')).toBe('http://host.docker.internal:4010');
    expect(asaasBase('producao')).toBe('https://api.asaas.com/v3');
  });

  it('fora do Deno (sem a global): sandbox de verdade', () => {
    expect(asaasBase('sandbox')).toBe('https://sandbox.asaas.com/api/v3');
  });
});
