// Avisos por push, PR B: quando o convite aparece, o iPhone sem o app,
// o "?aviso=" do toque num aviso e o número no ícone.
import { describe, expect, it, vi } from 'vitest';
import { ADIAR_DIAS, avisoDaBusca, iphoneSemApp, lerAdiado, numeroNoIcone, qualConvite } from './avisos';

const base = { disponivel: true, ativo: false, permissao: 'default' as const, iphoneSemApp: false, adiadoEm: null, agora: 1_000_000_000_000 };
const DIA = 24 * 60 * 60 * 1000;

describe('qualConvite', () => {
  it('pede para ativar quando o aparelho aceita e ainda não ativou', () => {
    expect(qualConvite(base)).toBe('ativar');
  });
  it('some quando já ativou, quando o navegador bloqueou ou sem push', () => {
    expect(qualConvite({ ...base, ativo: true })).toBeNull();
    expect(qualConvite({ ...base, permissao: 'denied' })).toBeNull();
    expect(qualConvite({ ...base, disponivel: false })).toBeNull();
  });
  it('"Agora não" esconde por 30 dias', () => {
    expect(qualConvite({ ...base, adiadoEm: base.agora - (ADIAR_DIAS - 1) * DIA })).toBeNull();
    expect(qualConvite({ ...base, adiadoEm: base.agora - (ADIAR_DIAS + 1) * DIA })).toBe('ativar');
  });
  it('no iPhone sem o app, ensina a instalar (mesmo sem push no navegador)', () => {
    expect(qualConvite({ ...base, disponivel: false, permissao: 'unsupported', iphoneSemApp: true })).toBe('instalar');
  });
});

describe('iphoneSemApp', () => {
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15';
  const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
  it('iPhone no Safari, sem o app', () => expect(iphoneSemApp(IPHONE, false, 5)).toBe(true));
  it('iPhone pelo app da Tela de Início', () => expect(iphoneSemApp(IPHONE, true, 5)).toBe(false));
  it('iPad que se diz Mac (tem toque)', () => expect(iphoneSemApp(IPAD, false, 5)).toBe(true));
  it('Mac de verdade e Android ficam de fora', () => {
    expect(iphoneSemApp(IPAD, false, 0)).toBe(false);
    expect(iphoneSemApp('Mozilla/5.0 (Linux; Android 14)', false, 5)).toBe(false);
  });
});

describe('lerAdiado e avisoDaBusca', () => {
  it('lê o momento guardado', () => {
    expect(lerAdiado('1700000000000')).toBe(1_700_000_000_000);
    expect(lerAdiado(null)).toBeNull();
    expect(lerAdiado('lixo')).toBeNull();
  });
  it('só aceita id de aviso válido', () => {
    expect(avisoDaBusca('?aviso=33333333-3333-4333-8333-333333333333')).toBe('33333333-3333-4333-8333-333333333333');
    expect(avisoDaBusca('?aviso=<script>')).toBeNull();
    expect(avisoDaBusca('')).toBeNull();
  });
});

describe('numeroNoIcone', () => {
  it('põe o número e apaga quando zera; sem a API, não faz nada', () => {
    const nav = { setAppBadge: vi.fn(async () => undefined), clearAppBadge: vi.fn(async () => undefined) };
    numeroNoIcone(3, nav);
    expect(nav.setAppBadge).toHaveBeenCalledWith(3);
    numeroNoIcone(0, nav);
    expect(nav.clearAppBadge).toHaveBeenCalled();
    expect(() => numeroNoIcone(2, {})).not.toThrow();
  });
});
