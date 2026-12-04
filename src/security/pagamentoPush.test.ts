// Segurança C14, C21 e C22 (lado do app e das Edge Functions).
// C14: process-payment cobrava por PIX ou cartão mesmo com o método desligado
//      pela clínica, e aceitava qualquer número de parcelas.
// C21: o service worker abria qualquer endereço vindo no aviso (link externo
//      com cara de aviso da clínica).
// C22: sair da conta não desligava o push do aparelho; os avisos da pessoa
//      seguiam chegando para quem usasse o navegador depois.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { metodoAceito, parcelasDaCobranca } from '../../supabase/functions/_shared/pagamentoCliente.ts';

const ler = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

describe('método e parcelas do pagamento online (C14)', () => {
  it('cartão desligado pela clínica não é aceito', () => {
    expect(metodoAceito({ aceita_pix: true, aceita_cartao: false }, 'cartao_credito')).toBe(false);
  });
  it('PIX desligado pela clínica não é aceito', () => {
    expect(metodoAceito({ aceita_pix: false, aceita_cartao: true }, 'pix')).toBe(false);
  });
  it('método ligado é aceito', () => {
    expect(metodoAceito({ aceita_pix: true, aceita_cartao: true }, 'pix')).toBe(true);
  });
  it('sem configuração, nada é aceito', () => {
    expect(metodoAceito(null, 'pix')).toBe(false);
  });
  it('PIX é sempre à vista', () => {
    expect(parcelasDaCobranca('pix', 6)).toBe(1);
  });
  it('cartão fica entre 1 e 12 parcelas', () => {
    expect(parcelasDaCobranca('cartao_credito', 48)).toBe(12);
    expect(parcelasDaCobranca('cartao_credito', -3)).toBe(1);
    expect(parcelasDaCobranca('cartao_credito', 'x')).toBe(1);
    expect(parcelasDaCobranca('cartao_credito', 3)).toBe(3);
  });
  it('process-payment usa as duas regras', () => {
    const fonte = ler('supabase/functions/process-payment/handler.ts');
    expect(fonte.includes('metodoAceito(') && fonte.includes('parcelasDaCobranca(')).toBe(true);
  });
});

describe('clique no aviso (C21)', () => {
  // Carrega o public/sw.js com um "self" falso e devolve o handler do clique.
  function cliqueDoSw() {
    const handlers: Record<string, (e: unknown) => void> = {};
    const openWindow = vi.fn(async () => null);
    const fakeSelf = {
      location: { href: 'https://app.vellora.test/sw.js?v=1', origin: 'https://app.vellora.test' },
      addEventListener: (tipo: string, fn: (e: unknown) => void) => { handlers[tipo] = fn; },
      clients: { matchAll: async () => [], openWindow, claim: async () => undefined },
      registration: { showNotification: async () => undefined },
      skipWaiting: async () => undefined,
    };
    new Function('self', 'caches', ler('public/sw.js'))(fakeSelf, {});
    return {
      openWindow,
      clicar: async (url: string) => {
        let espera: Promise<unknown> = Promise.resolve();
        handlers.notificationclick({
          notification: { close: () => undefined, data: { url } },
          waitUntil: (p: Promise<unknown>) => { espera = p; },
        });
        await espera;
      },
    };
  }

  it('endereço de outro site abre a página inicial do app', async () => {
    const sw = cliqueDoSw();
    await sw.clicar('https://golpe.example/login');
    expect(sw.openWindow).toHaveBeenCalledWith('https://app.vellora.test/');
  });
  it('endereço "//outro-site" também não sai do app', async () => {
    const sw = cliqueDoSw();
    await sw.clicar('//golpe.example/login');
    expect(sw.openWindow).toHaveBeenCalledWith('https://app.vellora.test/');
  });
  it('caminho do próprio app continua abrindo', async () => {
    const sw = cliqueDoSw();
    await sw.clicar('/agenda?id=1');
    expect(sw.openWindow).toHaveBeenCalledWith('https://app.vellora.test/agenda?id=1');
  });
});

const { disablePush } = vi.hoisted(() => ({ disablePush: vi.fn(async () => undefined) }));
vi.mock('@/lib/push', () => ({ disablePush }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      signOut: vi.fn(async () => ({ error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => undefined } } })),
    },
  },
}));

describe('sair da conta (C22)', () => {
  it('desliga o push deste aparelho antes de encerrar a sessão', async () => {
    const { supabase } = await import('@/lib/supabase');
    const { useAuth } = await import('@/stores/auth');
    useAuth.setState({ isAuthenticated: true, userId: '00000000-0000-0000-0000-0000000000a1' });
    await useAuth.getState().logout();
    expect(disablePush).toHaveBeenCalled();
    const ordemPush = disablePush.mock.invocationCallOrder[0];
    const ordemSaida = vi.mocked(supabase.auth.signOut).mock.invocationCallOrder[0];
    expect(ordemPush).toBeLessThan(ordemSaida);
  });
});
