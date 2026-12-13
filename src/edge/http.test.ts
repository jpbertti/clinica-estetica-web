// Item 7.2: respostas HTTP compartilhadas das Edge Functions (_shared/http.ts).
// CORS, JSON, erro de regra, preflight e leitura do corpo no mesmo formato.
import { describe, expect, it } from 'vitest';
import {
  comCors,
  cors,
  fail,
  ipDoCliente,
  json,
  lerCorpo,
  ORIGEM_PERMITIDA,
  origemDoApp,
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

describe('origemDoApp e comCors (só o app chama as funções pelo navegador)', () => {
  it('aceita o domínio, os previews da Vercel e o localhost', () => {
    for (const o of [
      'https://lembre.app.br',
      'https://www.lembre.app.br',
      'https://lembre-git-fix-seguranca-banco-emporium-da-arte-s-projects.vercel.app',
      'https://lembre-a1b2c3d4e-emporium-da-arte-s-projects.vercel.app',
      'http://localhost:5173',
      'http://127.0.0.1:4173',
    ]) {
      expect(origemDoApp(o), o).toBe(true);
    }
  });

  it('recusa outros sites, http no domínio e imitações', () => {
    for (const o of [
      null,
      '',
      'https://evil.com',
      'http://lembre.app.br',
      'https://lembre.app.br.evil.com',
      'https://evil-emporium-da-arte-s-projects.vercel.app',
      'https://lembre-x-emporium-da-arte-s-projects.vercel.app.evil.com',
      'https://localhost.evil.com',
    ]) {
      expect(origemDoApp(o), String(o)).toBe(false);
    }
  });

  const comOrigem = (origem?: string) =>
    new Request(URL_FN, { method: 'POST', headers: origem ? { Origin: origem } : {} });

  it('devolve a origem do app no lugar do *', async () => {
    const r = await comCors(() => json({ ok: true }))(comOrigem('https://lembre.app.br'));
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('https://lembre.app.br');
    expect(r.headers.get('Vary')).toContain('Origin');
    expect(await r.json()).toEqual({ ok: true });
  });

  it('tira o cabeçalho para outro site e responde o preflight sem liberar', async () => {
    const r = await comCors((req) => preflight(req) ?? json({}))(
      new Request(URL_FN, { method: 'OPTIONS', headers: { Origin: 'https://evil.com' } }),
    );
    expect(r.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('mantém status e corpo; pedido sem Origin (servidor) segue igual', async () => {
    const r = await comCors(() => fail('forbidden'))(comOrigem());
    expect(r.status).toBe(200);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(await r.json()).toMatchObject({ ok: false, code: 'forbidden' });
  });
});

// Auditoria 12/12, V11: o limite por IP do cadastro de clínica não pode usar
// um valor que quem chama escolhe.
describe('ipDoCliente', () => {
  const h = (v: Record<string, string>) => new Headers(v);

  it('usa o cf-connecting-ip, que o Cloudflare sobrescreve', () => {
    expect(ipDoCliente(h({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '1.1.1.1, 203.0.113.7' }))).toBe('203.0.113.7');
  });

  it('sem cf-connecting-ip, usa o último salto do x-forwarded-for, nunca o primeiro', () => {
    expect(ipDoCliente(h({ 'x-forwarded-for': '6.6.6.6, 198.51.100.4' }))).toBe('198.51.100.4');
    expect(ipDoCliente(h({ 'x-forwarded-for': ' 198.51.100.4 ' }))).toBe('198.51.100.4');
  });

  it('sem nenhum dos dois, devolve null', () => {
    expect(ipDoCliente(h({}))).toBeNull();
    expect(ipDoCliente(h({ 'x-forwarded-for': ' , ' }))).toBeNull();
  });
});
