// Auditoria 12/12, item 10.22: cadastrar-clinica (cadastro público). Roda o
// handler com Supabase, Turnstile e e-mail falsos: campos conferidos antes de
// tudo, CAPTCHA obrigatório, limite por IP e e-mail antes de criar a conta, e
// erro do banco que não é para o usuário não vai cru para o navegador.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cadastrarClinica, type DepsCadastro } from '../../supabase/functions/cadastrar-clinica/handler.ts';
import { supabaseFalso } from '@/test/supabaseFalso';

const PLANO = '11111111-2222-4333-8444-555555555555';

type Cenario = {
  secret?: string | undefined;
  semCaptcha?: boolean;
  captchaOk?: boolean;
  captchaFalha?: boolean;
  limite?: boolean;
  erroLimite?: boolean;
  erroCadastro?: string;
  link?: string | null;
  email?: unknown;
};

let fetchFalso: ReturnType<typeof vi.fn>;
let avisarPorEmail: ReturnType<typeof vi.fn>;
let gerarLinkAuth: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

function montar(c: Cenario = {}) {
  fetchFalso = vi.fn(async () => {
    if (c.captchaFalha) throw new Error('rede');
    return new Response(JSON.stringify({ success: c.captchaOk ?? true }));
  });
  avisarPorEmail = vi.fn(async () => ('email' in c ? c.email : { ok: true }));
  gerarLinkAuth = vi.fn(async () => ('link' in c ? c.link : 'https://auth.test/confirmar'));
  const banco = supabaseFalso(
    { consentimentos: [], configuracoes_clinica: [{ id: 'cfg-1', clinica_id: 'cl-novo' }], clinicas: [{ id: 'cl-novo' }], assinaturas_clinicas: [{ id: 'as-1', clinica_id: 'cl-novo', ciclo: 'mensal' }] },
    {
      rpc: {
        cadastro_clinica_tentativa: () =>
          c.erroLimite ? { data: null, error: { message: 'falhou' } } : { data: c.limite ?? true, error: null },
        register_clinic_owner: () =>
          c.erroCadastro
            ? { data: null, error: { message: c.erroCadastro } }
            : { data: { user_id: 'u-novo', clinica_id: 'cl-novo', trial_ate: '2027-01-12' }, error: null },
      },
    },
  );
  const deps: DepsCadastro = {
    svc: banco.svc as unknown as DepsCadastro['svc'],
    supabaseUrl: 'https://proj.supabase.co',
    captcha: {
      secret: 'secret' in c ? c.secret : 'segredo-turnstile',
      semCaptcha: c.semCaptcha ?? false,
      fetch: fetchFalso as unknown as typeof fetch,
    },
    avisarPorEmail: avisarPorEmail as unknown as DepsCadastro['avisarPorEmail'],
    gerarLinkAuth: gerarLinkAuth as unknown as DepsCadastro['gerarLinkAuth'],
    linkApp: (caminho) => `https://app.test${caminho}`,
  };
  return { banco, deps };
}

const PEDIDO = {
  ownerEmail: ' Dona@Exemplo.com ',
  ownerPassword: 'senha-forte-1',
  ownerNome: 'Ana Teste',
  clinicaNome: 'Clínica Teste',
  clinicaSlug: 'clinica-teste',
  clinicaCidade: 'Cidade Teste',
  clinicaUf: 'sp',
  clinicaEndereco: 'Rua Teste, 1',
  planoId: PLANO,
  captchaToken: 'token-captcha',
  aceiteVersao: '2026-12-01',
  privacidadeVersao: '2026-11-01',
};

function pedido(corpo: unknown, metodo = 'POST'): Request {
  return new Request('https://fn.local/cadastrar-clinica', {
    method: metodo,
    headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.7', 'user-agent': 'navegador-teste' },
    body: metodo === 'POST' ? (typeof corpo === 'string' ? corpo : JSON.stringify(corpo)) : undefined,
  });
}

async function cadastrar(corpo: unknown = PEDIDO, c: Cenario = {}) {
  const m = montar(c);
  const res = await cadastrarClinica(pedido(corpo), m.deps);
  return { ...m, res, corpo: (await res.json()) as Record<string, any> };
}

const criouConta = (banco: ReturnType<typeof supabaseFalso>) => banco.rpcs.some((r) => r.nome === 'register_clinic_owner');

describe('cadastrar-clinica: campos', () => {
  it('preflight responde e outro método recebe 405', async () => {
    const { deps } = montar();
    expect((await cadastrarClinica(pedido(null, 'OPTIONS'), deps)).status).toBe(200);
    expect((await cadastrarClinica(pedido(null, 'GET'), deps)).status).toBe(405);
  });

  it('cada campo inválido tem o seu código, antes do CAPTCHA e do banco', async () => {
    const casos: Array<[Record<string, unknown> | string, string]> = [
      ['nao e json', 'invalid_json'],
      [{ ...PEDIDO, ownerNome: '  ' }, 'invalid_input'],
      [{ ...PEDIDO, ownerEmail: 'sem-arroba' }, 'invalid_email'],
      [{ ...PEDIDO, ownerPassword: 'curta' }, 'weak_password'],
      [{ ...PEDIDO, ownerPassword: 'x'.repeat(73) }, 'weak_password'],
      [{ ...PEDIDO, clinicaSlug: 'Com Espaço' }, 'invalid_slug'],
      [{ ...PEDIDO, clinicaSlug: 'ab' }, 'invalid_slug'],
      [{ ...PEDIDO, planoId: 'plano-1' }, 'invalid_plan'],
      [{ ...PEDIDO, aceiteVersao: undefined }, 'aceite_obrigatorio'],
    ];
    for (const [corpo, code] of casos) {
      const { corpo: r, banco } = await cadastrar(corpo);
      expect(r, code).toMatchObject({ ok: false, code });
      expect(fetchFalso).not.toHaveBeenCalled();
      expect(banco.rpcs).toEqual([]);
    }
  });
});

describe('cadastrar-clinica: CAPTCHA e limite', () => {
  it('sem a chave do Turnstile o cadastro fica fechado', async () => {
    const { corpo, banco } = await cadastrar(PEDIDO, { secret: undefined });
    expect(corpo).toMatchObject({ ok: false, code: 'captcha_indisponivel' });
    expect(banco.rpcs).toEqual([]);
  });

  it('sem a chave, só abre com CADASTRO_SEM_CAPTCHA (desenvolvimento local)', async () => {
    const { corpo } = await cadastrar(PEDIDO, { secret: undefined, semCaptcha: true });
    expect(corpo).toMatchObject({ ok: true });
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('CAPTCHA recusado, vazio ou Turnstile fora do ar: captcha_invalido e nenhuma conta', async () => {
    for (const [corpo, c] of [
      [PEDIDO, { captchaOk: false }],
      [PEDIDO, { captchaFalha: true }],
      [{ ...PEDIDO, captchaToken: '' }, {}],
    ] as const) {
      const r = await cadastrar(corpo, c);
      expect(r.corpo).toMatchObject({ ok: false, code: 'captcha_invalido' });
      expect(criouConta(r.banco)).toBe(false);
    }
  });

  it('o Turnstile recebe o token, a chave e o IP de quem chamou', async () => {
    await cadastrar();
    const form = fetchFalso.mock.calls[0][1].body as FormData;
    expect(fetchFalso.mock.calls[0][0]).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(Object.fromEntries(form)).toEqual({ secret: 'segredo-turnstile', response: 'token-captcha', remoteip: '203.0.113.7' });
  });

  it('limite por IP e e-mail: o IP vai só como hash, e passou do limite não cria conta', async () => {
    const { corpo, banco } = await cadastrar(PEDIDO, { limite: false });
    expect(corpo).toMatchObject({ ok: false, code: 'muitas_tentativas' });
    const tentativa = banco.rpcs[0];
    expect(tentativa.nome).toBe('cadastro_clinica_tentativa');
    expect(tentativa.args.p_email).toBe('dona@exemplo.com');
    expect(tentativa.args.p_ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(tentativa.args)).not.toContain('203.0.113.7');
    expect(criouConta(banco)).toBe(false);
  });

  it('erro ao contar a tentativa: server_error, sem criar conta', async () => {
    const { corpo, banco } = await cadastrar(PEDIDO, { erroLimite: true });
    expect(corpo).toMatchObject({ ok: false, code: 'server_error' });
    expect(criouConta(banco)).toBe(false);
  });
});

describe('cadastrar-clinica: cadastro', () => {
  it('e-mail ou slug em uso: a mensagem do banco vai para a tela', async () => {
    const msg = 'Slug clinica-teste já está em uso';
    expect((await cadastrar(PEDIDO, { erroCadastro: msg })).corpo).toEqual({ ok: false, code: 'conflict', message: msg });
  });

  it('outro erro do banco: mensagem genérica, sem o texto cru', async () => {
    const { corpo } = await cadastrar(PEDIDO, { erroCadastro: 'relation "x" does not exist' });
    expect(corpo).toMatchObject({ ok: false, code: 'server_error' });
    expect(JSON.stringify(corpo)).not.toContain('relation');
  });

  it('guarda o ciclo escolhido e o WhatsApp da página (T-53)', async () => {
    const { banco } = await cadastrar({ ...PEDIDO, ciclo: 'anual', ownerTelefone: '(11) 98888-7777' });
    expect(banco.tabelas.assinaturas_clinicas[0].ciclo).toBe('anual');
    expect(banco.tabelas.clinicas[0].whatsapp).toBe('(11) 98888-7777');
    expect(banco.tabelas.configuracoes_clinica[0].whatsapp).toBe('(11) 98888-7777');
  });

  it('ciclo desconhecido ou ausente: fica o padrão', async () => {
    for (const ciclo of ['semanal', undefined]) {
      const { banco, corpo } = await cadastrar({ ...PEDIDO, ciclo });
      expect(corpo.ok).toBe(true);
      expect(banco.tabelas.assinaturas_clinicas[0].ciclo).toBe('mensal');
    }
  });

  it('cria a conta, grava os aceites e o endereço e manda a confirmação com a senha escolhida', async () => {
    const { corpo, banco } = await cadastrar();
    expect(corpo).toEqual({ ok: true, userId: 'u-novo', clinicaId: 'cl-novo', trialAte: '2027-01-12', confirmacaoEnviada: true });
    expect(banco.rpcs[1].args).toMatchObject({ p_owner_email: 'dona@exemplo.com', p_clinica_slug: 'clinica-teste', p_plano_id: PLANO, p_trial_dias: 30 });
    expect(banco.tabelas.consentimentos.map((c) => [c.documento, c.versao, c.user_id])).toEqual([
      ['termos_clinica_dpa', '2026-12-01', 'u-novo'],
      ['privacidade_termos', '2026-11-01', 'u-novo'],
    ]);
    expect(banco.tabelas.configuracoes_clinica[0]).toMatchObject({ endereco: 'Rua Teste, 1', uf: 'SP' });
    expect(gerarLinkAuth).toHaveBeenCalledWith(expect.anything(), {
      tipo: 'signup',
      email: 'dona@exemplo.com',
      senha: 'senha-forte-1',
      destino: 'https://app.test/admin/boas-vindas',
    });
    expect(avisarPorEmail).toHaveBeenCalledWith(expect.objectContaining({
      para: 'dona@exemplo.com',
      modelo: 'boas_vindas',
      chave: 'boas-vindas:cl-novo',
      dados: expect.objectContaining({ nome: 'Ana', linkAcesso: 'https://auth.test/confirmar' }),
    }));
  });

  it('e-mail que não sai não desfaz o cadastro', async () => {
    for (const c of [{ email: null }, { link: null }]) {
      const { corpo } = await cadastrar(PEDIDO, c);
      expect(corpo).toMatchObject({ ok: true, clinicaId: 'cl-novo', confirmacaoEnviada: false });
    }
  });
});
