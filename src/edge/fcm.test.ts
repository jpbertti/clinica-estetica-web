// Avisos por push, PR A: entregador do FCM (app nativo do futuro). Assina o JWT
// da conta de serviço, troca pelo token de acesso (guardado até perto de
// vencer), chama messages:send e reconhece o aparelho que não existe mais.
import { describe, expect, it, vi } from 'vitest';
import { assinarJwt, corpoFcm, criarEnviadorFcm, lerContaServico, type ContaServico } from '../../supabase/functions/_shared/fcm.ts';

async function conta(): Promise<{ c: ContaServico; publica: CryptoKey }> {
  const par = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', par.privateKey));
  const b64 = btoa(String.fromCharCode(...der)).replace(/(.{64})/g, '$1\n');
  return {
    c: { project_id: 'lembre-teste', client_email: 'push@lembre-teste.iam.gserviceaccount.com', private_key: `-----BEGIN PRIVATE KEY-----\n${b64}\n-----END PRIVATE KEY-----\n` },
    publica: par.publicKey,
  };
}

const deB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (ch) => ch.charCodeAt(0));
const msg = { title: 'Novo agendamento', body: 'Amanhã às 14:00', url: '/minha-agenda', tipo: 'agendamento', notificacaoId: 'n1', naoLidas: 2 };

describe('FCM', () => {
  it('lerContaServico aceita o JSON do Firebase e recusa o incompleto', () => {
    expect(lerContaServico(JSON.stringify({ project_id: 'p', client_email: 'e', private_key: 'k', outro: 1 }))).toEqual({ project_id: 'p', client_email: 'e', private_key: 'k' });
    expect(lerContaServico('{"project_id":"p"}')).toBeNull();
    expect(lerContaServico('nao e json')).toBeNull();
    expect(lerContaServico(undefined)).toBeNull();
  });

  it('o JWT sai assinado com a chave da conta e com o escopo do FCM', async () => {
    const { c, publica } = await conta();
    const jwt = await assinarJwt(c, 1_800_000_000);
    const [h, d, s] = jwt.split('.');
    expect(JSON.parse(new TextDecoder().decode(deB64url(h)))).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(JSON.parse(new TextDecoder().decode(deB64url(d)))).toEqual({
      iss: c.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: 1_800_000_000,
      exp: 1_800_003_600,
    });
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', publica, deB64url(s), new TextEncoder().encode(`${h}.${d}`));
    expect(ok).toBe(true);
  });

  it('o corpo leva o aviso, os dados para abrir a tela e o número do ícone no iPhone', () => {
    expect(corpoFcm('tok', msg)).toEqual({
      message: {
        token: 'tok',
        notification: { title: 'Novo agendamento', body: 'Amanhã às 14:00' },
        data: { url: '/minha-agenda', tipo: 'agendamento', notificacaoId: 'n1' },
        android: { priority: 'high', notification: { tag: 'agendamento' } },
        apns: { payload: { aps: { sound: 'default', badge: 2 } } },
      },
    });
    expect(corpoFcm('tok', { ...msg, url: null, naoLidas: null }).message.data).not.toHaveProperty('url');
  });

  it('envia, guarda o token de acesso e reconhece aparelho morto', async () => {
    const { c } = await conta();
    const buscar = vi.fn(async (url: string) => {
      if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'acesso-1', expires_in: 3600 }));
      if (url.includes('messages:send') && buscar.mock.calls.length <= 3) return new Response('{}');
      return new Response(JSON.stringify({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }), { status: 404 });
    });
    const enviar = criarEnviadorFcm(c, buscar as unknown as typeof fetch, () => 1_800_000_000_000);
    expect(await enviar('tok-1', msg)).toBe('enviado');
    expect(await enviar('tok-2', msg)).toBe('enviado');
    // Um token de acesso só para os dois envios.
    expect(buscar.mock.calls.filter(([u]) => String(u).includes('oauth2'))).toHaveLength(1);
    const [url, init] = buscar.mock.calls[1] as unknown as [string, RequestInit];
    expect(url).toBe('https://fcm.googleapis.com/v1/projects/lembre-teste/messages:send');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer acesso-1');
    expect(await enviar('tok-3', msg)).toBe('morto');
  });

  it('400 com token inválido é morto; outros erros são falha', async () => {
    const { c } = await conta();
    let resposta = new Response('{"error":{"message":"The registration token is not a valid FCM registration token"}}', { status: 400 });
    const buscar = vi.fn(async (url: string) =>
      url.includes('oauth2') ? new Response(JSON.stringify({ access_token: 'a' })) : resposta,
    );
    const enviar = criarEnviadorFcm(c, buscar as unknown as typeof fetch);
    expect(await enviar('t', msg)).toBe('morto');
    resposta = new Response('{"error":{"status":"UNAVAILABLE"}}', { status: 503 });
    expect(await enviar('t', msg)).toBe('falha');
  });
});
