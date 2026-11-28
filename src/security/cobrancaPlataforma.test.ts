// Segurança da cobrança da plataforma nas Edge Functions (C17, C18, C19, C20).
// C17: em teste grátis com cartão já cadastrado, trocar para o plano mais caro
//      não atualizava a recorrência no Asaas (cobrava o plano barato).
// C18/C19: o cupom era procurado com ILIKE e o uso era regravado depois do
//      Asaas; agora o resgate é uma RPC atômica no banco (teste em
//      supabase/tests/seguranca_c09_c16_c19_cobranca.sql).
// C20: o cliente do Asaas era achado só pelo CPF/CNPJ que a pessoa digitou,
//      então dava para cair no cliente de outra clínica ou pessoa.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findOrCreateCustomer } from '../../supabase/functions/_shared/asaas.ts';
import { precoMensalDaTroca, trocaDePlanoNoGateway } from '../../supabase/functions/_shared/assinatura.ts';

const ler = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

describe('troca de plano (C17)', () => {
  it('em teste grátis com recorrência no Asaas, atualiza a recorrência', () => {
    expect(trocaDePlanoNoGateway({ status: 'trial', gateway_subscription_id: 'sub_123' })).toBe('atualizar_recorrencia');
  });
  it('ativa com recorrência atualiza a recorrência', () => {
    expect(trocaDePlanoNoGateway({ status: 'ativa', gateway_subscription_id: 'sub_123' })).toBe('atualizar_recorrencia');
  });
  it('teste grátis sem cartão troca só no banco', () => {
    expect(trocaDePlanoNoGateway({ status: 'trial', gateway_subscription_id: null })).toBe('sem_gateway');
  });
  it('plano pago parcelado (cobrança avulsa) não troca sem nova contratação', () => {
    expect(trocaDePlanoNoGateway({ status: 'ativa', gateway_subscription_id: 'pay_123' })).toBe('bloquear');
  });
  it('assinatura cancelada ou expirada não troca (precisa assinar de novo)', () => {
    expect(trocaDePlanoNoGateway({ status: 'cancelada', gateway_subscription_id: 'sub_123' })).toBe('bloquear');
    expect(trocaDePlanoNoGateway({ status: 'expirada', gateway_subscription_id: null })).toBe('bloquear');
  });
  it('plano inativo não tem preço de troca', () => {
    expect(precoMensalDaTroca({ ativo: false, preco_mensal: 49.99 }, { preco_mensal: 49.99 })).toBeNull();
  });
  it('sem preço ativo para o ciclo não usa o preço mensal do plano', () => {
    expect(precoMensalDaTroca({ ativo: true, preco_mensal: 19.99 }, null)).toBeNull();
  });
  it('plano e ciclo ativos usam o preço do ciclo', () => {
    expect(precoMensalDaTroca({ ativo: true, preco_mensal: 49.99 }, { preco_mensal: 39.99 })).toBe(39.99);
  });
});

describe('cliente do Asaas preso ao dono (C20)', () => {
  afterEach(() => vi.unstubAllGlobals());

  // Asaas falso: outra clínica já tem cliente com o mesmo CNPJ.
  function asaasFalso(proprio: { id: string } | null) {
    const chamadas: { metodo: string; url: string; corpo?: unknown }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const metodo = init?.method ?? 'GET';
        chamadas.push({ metodo, url, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
        let data: unknown = {};
        if (metodo === 'GET' && url.includes('externalReference=')) data = { data: proprio ? [proprio] : [] };
        else if (metodo === 'GET' && url.includes('cpfCnpj=')) data = { data: [{ id: 'cus_OUTRA', externalReference: 'clinica-outra' }] };
        else if (metodo === 'POST' && url.endsWith('/customers')) data = { id: 'cus_NOVO' };
        return new Response(JSON.stringify(data), { status: 200 });
      }),
    );
    return chamadas;
  }

  const entrada = {
    name: 'Clínica X',
    cpfCnpj: '22222222000122',
    externalReference: 'clinica-x',
  } as Parameters<typeof findOrCreateCustomer>[2];

  it('não usa o cliente de outra clínica só porque o CNPJ bate', async () => {
    const chamadas = asaasFalso(null);
    const id = await findOrCreateCustomer('sandbox', 'chave-teste', entrada);
    expect(id).not.toBe('cus_OUTRA');
    const criado = chamadas.find((c) => c.metodo === 'POST');
    expect((criado?.corpo as { externalReference?: string } | undefined)?.externalReference).toBe('clinica-x');
  });

  it('reaproveita o cliente que já é da própria clínica', async () => {
    asaasFalso({ id: 'cus_PROPRIO' });
    expect(await findOrCreateCustomer('sandbox', 'chave-teste', entrada)).toBe('cus_PROPRIO');
  });

  it('toda chamada de findOrCreateCustomer informa o dono (externalReference)', () => {
    const arquivos = [
      'supabase/functions/subscription-create/index.ts',
      'supabase/functions/payment-method/index.ts',
      'supabase/functions/process-payment/index.ts',
    ];
    const semDono = arquivos.filter((f) =>
      ler(f)
        .split('findOrCreateCustomer(')
        .slice(1)
        .some((trecho) => !trecho.slice(0, trecho.indexOf('})')).includes('externalReference')),
    );
    expect(semDono).toEqual([]);
  });
});

describe('cupom da mensalidade no servidor (C18, C19)', () => {
  const fonte = ler('supabase/functions/subscription-create/index.ts');

  it('não procura o cupom com ilike (curinga % e _)', () => {
    expect(/\.ilike\(\s*'codigo'/.test(fonte)).toBe(false);
  });
  it('resgata o cupom pela RPC atômica', () => {
    expect(fonte.includes('fn_cupom_plataforma_resgatar')).toBe(true);
  });
  it('não regrava o contador de usos na Edge Function', () => {
    expect(/usos:\s*\(/.test(fonte)).toBe(false);
  });
});
