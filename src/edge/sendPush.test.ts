// Avisos por push, PR A: send-push entrega cada aparelho pelo seu caminho
// (web por VAPID, Android e iPhone pelo FCM), apaga os mortos, não derruba
// os outros quando falta um entregador e manda tipo, id, link e não lidas.
import { describe, expect, it, vi } from 'vitest';
import { conteudoWeb, enviarPush, lerPedido, type DepsPush, type Inscricao } from '../../supabase/functions/send-push/handler.ts';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const N1 = '33333333-3333-4333-8333-333333333333';

const web = (id: string): Inscricao => ({ id, plataforma: 'web', endpoint: `https://push.test/${id}`, p256dh: 'k', auth: 'a', token: null });
const nativo = (id: string, plataforma: 'android' | 'ios' = 'android'): Inscricao => ({
  id, plataforma, endpoint: null, p256dh: null, auth: null, token: `token-${id}`,
});

function deps(subs: Inscricao[], parcial: Partial<DepsPush> = {}): DepsPush {
  return {
    listar: vi.fn(async () => subs),
    web: vi.fn(async () => 'enviado' as const),
    fcm: vi.fn(async () => 'enviado' as const),
    apagar: vi.fn(async () => undefined),
    marcarUso: vi.fn(async () => undefined),
    ...parcial,
  };
}

const pedido = { userId: U1, title: 'Novo agendamento', body: 'Amanhã às 14:00', tipo: 'agendamento', notificacaoId: N1, url: '/admin/agendamentos', naoLidas: 3 };

describe('send-push', () => {
  it('entrega web pelo VAPID e nativo pelo FCM, com o mesmo aviso', async () => {
    const d = deps([web('w1'), nativo('a1'), nativo('i1', 'ios')]);
    const r = await enviarPush(pedido, d);
    expect(r).toEqual({ status: 200, corpo: { inscricoes: 3, enviados: 3, removidos: 0, falhas: 0, semEntregador: 0 } });
    const aviso = { title: 'Novo agendamento', body: 'Amanhã às 14:00', url: '/admin/agendamentos', tipo: 'agendamento', notificacaoId: N1, naoLidas: 3 };
    expect(d.web).toHaveBeenCalledWith({ endpoint: 'https://push.test/w1', p256dh: 'k', auth: 'a' }, aviso);
    expect(d.fcm).toHaveBeenCalledWith('token-a1', aviso);
    expect(d.fcm).toHaveBeenCalledWith('token-i1', aviso);
    expect(d.marcarUso).toHaveBeenCalledWith(['w1', 'a1', 'i1']);
  });

  it('sem FCM configurado, o nativo fica em semEntregador e a web segue', async () => {
    const d = deps([web('w1'), nativo('a1')], { fcm: null });
    const r = await enviarPush(pedido, d);
    expect(r.corpo).toMatchObject({ enviados: 1, semEntregador: 1, falhas: 0 });
  });

  it('sem VAPID, a web fica em semEntregador', async () => {
    const r = await enviarPush(pedido, deps([web('w1')], { web: null }));
    expect(r.corpo).toMatchObject({ enviados: 0, semEntregador: 1 });
  });

  it('aparelho morto é apagado; falha não apaga nem marca uso', async () => {
    const d = deps([web('w1'), web('w2'), nativo('a1')], {
      web: vi.fn(async (s) => (s.endpoint.endsWith('w1') ? ('morto' as const) : ('falha' as const))),
      fcm: vi.fn(async () => 'morto' as const),
    });
    const r = await enviarPush(pedido, d);
    expect(r.corpo).toMatchObject({ enviados: 0, removidos: 2, falhas: 1 });
    expect(d.apagar).toHaveBeenCalledWith(['w1', 'a1']);
    expect(d.marcarUso).not.toHaveBeenCalled();
  });

  it('um entregador que lança erro conta como falha e não para os outros', async () => {
    const d = deps([web('w1'), nativo('a1')], { web: vi.fn(async () => { throw new Error('rede'); }) });
    const r = await enviarPush(pedido, d);
    expect(r.corpo).toMatchObject({ enviados: 1, falhas: 1 });
  });

  it('sem pessoa válida, recusa com 400', async () => {
    expect((await enviarPush({ title: 'x' }, deps([]))).status).toBe(400);
    expect((await enviarPush({ userId: 'nao-e-uuid' }, deps([]))).status).toBe(400);
    expect((await enviarPush(null, deps([]))).status).toBe(400);
  });

  it('várias pessoas, sem repetir', async () => {
    const d = deps([]);
    await enviarPush({ userId: U1, userIds: [U1, U2] }, d);
    expect(d.listar).toHaveBeenCalledWith([U1, U2]);
  });
});

describe('lerPedido', () => {
  it('link de outro site não vai no aviso', () => {
    for (const url of ['https://golpe.example', '//golpe.example', '/\\golpe.example', 'javascript:alert(1)']) {
      expect(lerPedido({ ...pedido, url })?.aviso.url).toBeNull();
    }
    expect(lerPedido({ ...pedido, url: null })?.aviso.url).toBeNull();
  });

  it('sem título usa "Lembrê"; números estranhos de não lidas viram null', () => {
    const a = lerPedido({ userId: U1, naoLidas: -1 })!.aviso;
    expect(a.title).toBe('Lembrê');
    expect(a.naoLidas).toBeNull();
    expect(lerPedido({ userId: U1, naoLidas: 2.7 })!.aviso.naoLidas).toBe(2);
  });
});

describe('conteudoWeb', () => {
  it('leva o que o service worker usa para abrir a tela e o número do ícone', () => {
    expect(JSON.parse(conteudoWeb(lerPedido(pedido)!.aviso))).toEqual({
      title: 'Novo agendamento', body: 'Amanhã às 14:00', url: '/admin/agendamentos', tipo: 'agendamento', id: N1, naoLidas: 3,
    });
  });
});
