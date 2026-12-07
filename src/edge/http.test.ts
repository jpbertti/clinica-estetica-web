// Item 7.2: respostas HTTP compartilhadas das Edge Functions (_shared/http.ts).
// CORS, JSON, erro de regra, preflight e leitura do corpo no mesmo formato.
import { describe, expect, it } from 'vitest';
import {
  cors,
  fail,
  json,
  lerCorpo,
  ORIGEM_PERMITIDA,
  preflight,
} from '../../supabase/functions/_shared/http.ts';

const URL_FN = 'https://x.supabase.co/functions/v1/teste';

function pedido(metodo: string, corpo?: string): Request {
  return new Request(URL_FN, { method: metodo, body: corpo });
}

describe('cors', () => {
  it('libera a origem configurada e sempre inclui OPTIONS', () => {
    expect(cors()).toEqual({
      'Access-Control-Allow-Origin': ORIGEM_PERMITIDA,
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    });
    expect(cors(['GET'])['Access-Control-Allow-Methods']).toBe('GET, OPTIONS');
  });
});

describe('json e fail', () => {
  it('json devolve o corpo, o status e os cabeçalhos', async () => {
    const r = json({ ok: true }, 201);
    expect(r.status).toBe(201);
    expect(r.headers.get('Content-Type')).toBe('application/json');
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(ORIGEM_PERMITIDA);
    expect(await r.json()).toEqual({ ok: true });
  });

  it('fail é 200 com ok:false, código e mensagem', async () => {
    const r = fail('forbidden', 'Sem acesso.');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: false, code: 'forbidden', message: 'Sem acesso.' });
  });
});

describe('preflight', () => {
  it('responde o OPTIONS', async () => {
    const r = preflight(pedido('OPTIONS'));
    expect(r?.status).toBe(200);
    expect(await r?.text()).toBe('ok');
    expect(r?.headers.get('Access-Control-Allow-Methods')).toBe('POST, OPTIONS');
  });

  it('recusa método fora da lista com 405', async () => {
    const r = preflight(pedido('GET'));
    expect(r?.status).toBe(405);
    expect(await r?.json()).toEqual({ error: 'method_not_allowed' });
  });

  it('deixa seguir o método aceito', () => {
    expect(preflight(pedido('POST'))).toBeNull();
    expect(preflight(pedido('GET'), ['GET'])).toBeNull();
  });
});

describe('lerCorpo', () => {
  it('devolve o objeto JSON', async () => {
    expect(await lerCorpo<{ a: number }>(pedido('POST', '{"a":1}'))).toEqual({ a: 1 });
  });

  it.each([
    ['JSON inválido', '{a'],
    ['corpo vazio', undefined],
    ['null', 'null'],
    ['lista', '[1,2]'],
    ['texto', '"oi"'],
  ])('devolve null para %s', async (_nome, corpo) => {
    expect(await lerCorpo(pedido('POST', corpo))).toBeNull();
  });
});
