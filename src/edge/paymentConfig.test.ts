// Auditoria 12/12, V10: payment-config (chave Asaas da clínica). Roda o
// handler com Supabase e Asaas falsos: só admin da clínica (ou super admin)
// mexe, e o texto cru do banco ou do Asaas não vai para o navegador.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configurarPagamento, type DepsConfig } from '../../supabase/functions/payment-config/handler.ts';
import { supabaseFalso } from '@/test/supabaseFalso';

const CHAVE = '$aact_chave_de_teste_com_mais_de_20';
const SEGREDOS_ANTIGOS = { chave_api: 'chave-antiga-xxxxxxxxxxxx', webhook_id: 'wh-antigo', ambiente: 'sandbox' };

type Cenario = {
  admin?: boolean;
  superAdmin?: boolean;
  erroSalvar?: string;
  erroRemover?: string;
  falhaWebhook?: string;
  chaveValida?: boolean;
};

let asaas: { validateApiKey: ReturnType<typeof vi.fn>; createWebhook: ReturnType<typeof vi.fn>; deleteWebhook: ReturnType<typeof vi.fn>; randomToken: ReturnType<typeof vi.fn> };
let erroLog: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  erroLog = vi.spyOn(console, 'error').mockImplementation(() => {});
});

function montar(c: Cenario = {}) {
  asaas = {
    validateApiKey: vi.fn(async () => c.chaveValida ?? true),
    createWebhook: vi.fn(async () => {
      if (c.falhaWebhook) throw new Error(c.falhaWebhook);
      return 'wh-novo';
    }),
    deleteWebhook: vi.fn(async () => undefined),
    randomToken: vi.fn(() => 'token-novo'),
  };
  const usuario = supabaseFalso({}, {
    rpc: {
      is_clinic_admin: () => ({ data: c.admin ?? true, error: null }),
      is_super_admin: () => ({ data: c.superAdmin ?? false, error: null }),
    },
  });
  const servico = supabaseFalso({}, {
    rpc: {
      pagamento_segredos: () => ({ data: SEGREDOS_ANTIGOS, error: null }),
      pagamento_salvar_segredos: () => ({ data: null, error: c.erroSalvar ? { message: c.erroSalvar } : null }),
      pagamento_remover_segredos: () => ({ data: null, error: c.erroRemover ? { message: c.erroRemover } : null }),
    },
  });
  const deps: DepsConfig = {
    usuario: { id: 'u-1', email: 'admin@clinica.test' },
    asUser: usuario.svc as unknown as DepsConfig['asUser'],
    svc: servico.svc as unknown as DepsConfig['svc'],
    supabaseUrl: 'https://proj.supabase.co',
    asaas: asaas as unknown as DepsConfig['asaas'],
  };
  return { deps, servico };
}

const salvar = { action: 'salvar', clinicaId: 'cl-1', ambiente: 'sandbox', chaveApi: CHAVE };

async function corpo(r: Response) {
  return (await r.json()) as { ok: boolean; code?: string; message?: string; chaveFinal?: string };
}

describe('payment-config', () => {
  it('quem não é admin da clínica nem super admin recebe forbidden e nada é gravado', async () => {
    const { deps, servico } = montar({ admin: false });
    expect(await corpo(await configurarPagamento(salvar, deps))).toMatchObject({ ok: false, code: 'forbidden' });
    expect(servico.rpcs).toEqual([]);
    expect(asaas.createWebhook).not.toHaveBeenCalled();
  });

  it('o super admin pode configurar', async () => {
    const { deps } = montar({ admin: false, superAdmin: true });
    expect(await corpo(await configurarPagamento(salvar, deps))).toEqual({ ok: true, chaveFinal: CHAVE.slice(-4) });
  });

  it('salva: troca o webhook antigo pelo novo e devolve só os 4 últimos dígitos', async () => {
    const { deps, servico } = montar();
    expect(await corpo(await configurarPagamento(salvar, deps))).toEqual({ ok: true, chaveFinal: CHAVE.slice(-4) });
    expect(asaas.deleteWebhook).toHaveBeenCalledWith('sandbox', SEGREDOS_ANTIGOS.chave_api, 'wh-antigo');
    expect(asaas.createWebhook).toHaveBeenCalledWith('sandbox', CHAVE, expect.objectContaining({
      url: 'https://proj.supabase.co/functions/v1/asaas-webhook?c=cl-1',
      authToken: 'token-novo',
    }));
    expect(servico.rpcs.find((r) => r.nome === 'pagamento_salvar_segredos')?.args).toEqual({
      p_clinica: 'cl-1', p_ambiente: 'sandbox', p_chave_api: CHAVE, p_token: 'token-novo', p_webhook_id: 'wh-novo',
    });
  });

  it('erro do Asaas ao cadastrar o webhook: só o código vai ao navegador; o texto fica no log', async () => {
    const { deps } = montar({ falhaWebhook: 'HTTP 400: {"errors":[{"description":"conta interna 12345"}]}' });
    const r = await corpo(await configurarPagamento(salvar, deps));
    expect(r).toEqual({ ok: false, code: 'webhook_error' });
    expect(JSON.stringify(r)).not.toContain('12345');
    expect(erroLog).toHaveBeenCalled();
  });

  it('erro do banco ao salvar: desfaz o webhook e não devolve o texto do Postgres', async () => {
    const { deps } = montar({ erroSalvar: 'permission denied for schema vault' });
    const r = await corpo(await configurarPagamento(salvar, deps));
    expect(r).toEqual({ ok: false, code: 'db_error' });
    expect(asaas.deleteWebhook).toHaveBeenCalledWith('sandbox', CHAVE, 'wh-novo');
    expect(erroLog).toHaveBeenCalled();
  });

  it('erro do banco ao remover: também sem o texto do Postgres', async () => {
    const { deps } = montar({ erroRemover: 'relation "vault.secrets" does not exist' });
    const r = await corpo(await configurarPagamento({ action: 'remover', clinicaId: 'cl-1' }, deps));
    expect(r).toEqual({ ok: false, code: 'db_error' });
  });

  it('chave inválida ou curta: invalid_key, sem chamar o webhook', async () => {
    const { deps } = montar({ chaveValida: false });
    expect(await corpo(await configurarPagamento(salvar, deps))).toMatchObject({ code: 'invalid_key' });
    expect(await corpo(await configurarPagamento({ ...salvar, chaveApi: 'curta' }, deps))).toMatchObject({ code: 'invalid_key' });
    expect(asaas.createWebhook).not.toHaveBeenCalled();
  });

  it('sem clínica ou com ação desconhecida: invalid_input', async () => {
    const { deps } = montar();
    expect(await corpo(await configurarPagamento({ action: 'salvar' }, deps))).toMatchObject({ code: 'invalid_input' });
    expect(await corpo(await configurarPagamento({ action: 'apagar_tudo', clinicaId: 'cl-1' }, deps))).toMatchObject({ code: 'invalid_input' });
  });
});
