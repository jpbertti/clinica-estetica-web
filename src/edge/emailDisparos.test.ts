// Fase 5, item 5.1: quando cada e-mail transacional sai e com que dados.
// Os módulos de _shared/email rodam com um Supabase falso; os pontos que só
// existem em index.ts (Deno) são conferidos pelo código-fonte.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { adminsDaClinica, primeiroNome } from '../../supabase/functions/_shared/email/destinatarios.ts';
import { pedidoRecibo } from '../../supabase/functions/_shared/email/recibo.ts';
import {
  diasEntre,
  pedidoBoasVindasCliente,
  pedidoBoasVindasConta,
  pedidoConfirmacao,
  pedidoConviteEquipe,
  pedidoAvaliacaoLembrete,
  pedidoOrcamentoEnviado,
  pedidoOrcamentoVencendo,
  pedidoOrientacoesCliente,
  pedidoParabensCliente,
  pedidoReagendamento,
  pedidoRetornoCliente,
  pedidosTrialAcabando,
  textoPresente,
} from '../../supabase/functions/_shared/email/tarefas.ts';
import { dataBR, validarDados } from '../../supabase/functions/_shared/email/modelos.ts';
import { gerarLinkAuth } from '../../supabase/functions/_shared/email/linkAuth.ts';
import { processarEmail } from '../../supabase/functions/send-email/handler.ts';
import { processarWebhook, type DepsWebhook } from '../../supabase/functions/asaas-webhook/handler.ts';
import { supabaseFalso } from '@/test/supabaseFalso';

const CLINICA = '11111111-2222-4333-8444-555555555555';
const AG = '33333333-4444-4555-8666-777777777777';
const AGORA = new Date('2026-12-08T15:00:00Z'); // 08/12 12h em São Paulo
const link = (c: string) => `https://lembre.app.br${c}`;
const LINK_SENHA = 'https://proj.supabase.co/auth/v1/verify?token=abc&type=recovery';

const raiz = join(__dirname, '../..');
const ler = (p: string) => readFileSync(join(raiz, p), 'utf8');

function banco(extra: Record<string, Record<string, unknown>[]> = {}) {
  return supabaseFalso({
    clinicas: [
      {
        id: CLINICA,
        nome_comercial: 'Espaço Bella',
        slug: 'espaco-bella',
        email_contato: 'contato@bella.com.br',
        endereco: 'Rua das Flores, 10',
      },
    ],
    profissional_clinicas: [
      { profissional_id: 'adm-1', clinica_id: CLINICA, papel: 'admin', ativo: true },
      { profissional_id: 'adm-2', clinica_id: CLINICA, papel: 'admin', ativo: true },
      { profissional_id: 'adm-inativo', clinica_id: CLINICA, papel: 'admin', ativo: false },
      { profissional_id: 'prof-1', clinica_id: CLINICA, papel: 'profissional', ativo: true },
    ],
    perfis: [
      { id: 'adm-1', nome_completo: 'Ana Paula Souza', email: 'ana@bella.com.br' },
      { id: 'adm-2', nome_completo: 'Bia', email: null },
      { id: 'adm-inativo', nome_completo: 'Ex Admin', email: 'ex@bella.com.br' },
      { id: 'prof-1', nome_completo: 'Júlia Lima', email: 'julia@bella.com.br' },
      { id: 'cli-1', nome_completo: 'Carla Dias', email: 'carla@exemplo.com', tipo: 'cliente' },
    ],
    servicos: [{ id: 'srv-1', nome: 'Limpeza de pele' }],
    ...extra,
  });
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('destinatários', () => {
  it('primeiro nome, com padrão quando não há nome', () => {
    expect(primeiroNome('  Ana Paula Souza ')).toBe('Ana');
    expect(primeiroNome(null)).toBe('equipe');
    expect(primeiroNome('', 'cliente')).toBe('cliente');
  });

  it('só admins ativos e com e-mail', async () => {
    const { svc } = banco();
    expect(await adminsDaClinica(svc as never, CLINICA)).toEqual([{ id: 'adm-1', email: 'ana@bella.com.br', nome: 'Ana' }]);
  });

  it('dataBR de um timestamptz usa o dia de São Paulo', () => {
    expect(dataBR('2027-01-08T02:00:00+00:00')).toBe('07/01/2027');
    expect(dataBR('2027-01-08')).toBe('08/01/2027');
  });
});

describe('recibo', () => {
  const tx = (extra: Record<string, unknown> = {}) => ({
    pagamentos_transacoes: [
      {
        id: 'tx-1',
        clinica_id: CLINICA,
        agendamento_id: AG,
        cliente_id: 'cli-1',
        metodo: 'cartao_credito',
        tipo: 'total',
        parcelas: 3,
        valor: 180,
        ...extra,
      },
    ],
    agendamentos: [{ id: AG, cliente_id: 'cli-1', servico_id: 'srv-1' }],
  });

  it('para a cliente, com serviço, valor, forma e resposta para a clínica', async () => {
    const { svc } = banco(tx());
    const pedido = await pedidoRecibo(svc as never, 'tx-1', AGORA);
    expect(pedido).toEqual({
      para: 'carla@exemplo.com',
      modelo: 'recibo',
      dados: {
        nomeCliente: 'Carla',
        clinica: 'Espaço Bella',
        descricao: 'Limpeza de pele',
        valor: 180,
        pagoEm: AGORA.toISOString(),
        formaPagamento: 'Cartão de crédito em 3x',
      },
      chave: 'recibo:tx-1',
      responderPara: 'contato@bella.com.br',
    });
    expect(validarDados('recibo', pedido!.dados).ok).toBe(true);
  });

  it('sinal aparece na descrição; Pix sem parcelas', async () => {
    const { svc } = banco(tx({ tipo: 'sinal', metodo: 'pix', parcelas: 1 }));
    const pedido = await pedidoRecibo(svc as never, 'tx-1', AGORA);
    expect(pedido?.dados).toMatchObject({ descricao: 'Sinal: Limpeza de pele', formaPagamento: 'Pix' });
  });

  it('pacote pago online: o nome do pacote na descrição', async () => {
    const dados = tx({ agendamento_id: null, pacote_contratado_id: 'pc-1', metodo: 'pix', parcelas: 1, valor: 600 });
    const { svc } = banco({
      ...dados,
      pacotes_contratados: [{ id: 'pc-1', template_id: 'tpl-1' }],
      pacotes_templates: [{ id: 'tpl-1', titulo: 'Pacote Glow' }],
    });
    const pedido = await pedidoRecibo(svc as never, 'tx-1', AGORA);
    expect(pedido?.dados).toMatchObject({ descricao: 'Pacote: Pacote Glow', valor: 600, formaPagamento: 'Pix' });
  });

  it('orçamento pago online: sinal ou total do orçamento na descrição', async () => {
    const sinal = banco(tx({ agendamento_id: null, orcamento_id: 'orc-1', tipo: 'sinal', metodo: 'pix', parcelas: 1, valor: 150 }));
    expect((await pedidoRecibo(sinal.svc as never, 'tx-1', AGORA))?.dados).toMatchObject({
      descricao: 'Sinal do orçamento',
      valor: 150,
    });
    const total = banco(tx({ agendamento_id: null, orcamento_id: 'orc-1', tipo: 'total', metodo: 'pix', parcelas: 1, valor: 500 }));
    expect((await pedidoRecibo(total.svc as never, 'tx-1', AGORA))?.dados).toMatchObject({ descricao: 'Orçamento', valor: 500 });
  });

  it('link de pagamento pago pela cliente cadastrada: "Link de pagamento" na descrição', async () => {
    const { svc } = banco(tx({ agendamento_id: null, cobranca_avulsa_id: 'cob-1', metodo: 'pix', parcelas: 1, valor: 90 }));
    expect((await pedidoRecibo(svc as never, 'tx-1', AGORA))?.dados).toMatchObject({
      descricao: 'Link de pagamento',
      valor: 90,
    });
  });

  it('link pago por quem não tem conta: sem cliente, não monta', async () => {
    const { svc } = banco(tx({ agendamento_id: null, cobranca_avulsa_id: 'cob-1', cliente_id: null }));
    expect(await pedidoRecibo(svc as never, 'tx-1', AGORA)).toBeNull();
  });

  it('sem cliente com e-mail: não monta', async () => {
    const { svc, tabelas } = banco(tx());
    tabelas.perfis.find((p) => p.id === 'cli-1')!.email = null;
    expect(await pedidoRecibo(svc as never, 'tx-1', AGORA)).toBeNull();
  });
});

describe('recibo no asaas-webhook', () => {
  const TOKEN = 'token-da-clinica-com-32-caracteres';

  function webhook(statusTx: string) {
    const b = supabaseFalso(
      {
        ...banco().tabelas,
        pagamentos_transacoes: [
          {
            id: 'tx-1',
            provedor: 'asaas',
            clinica_id: CLINICA,
            gateway_payment_id: 'pay-1',
            agendamento_id: AG,
            cliente_id: 'cli-1',
            metodo: 'pix',
            tipo: 'total',
            parcelas: 1,
            valor: 200,
            status: statusTx,
          },
        ],
        agendamentos: [{ id: AG, cliente_id: 'cli-1', servico_id: 'srv-1' }],
      },
      {
        rpc: {
          pagamento_segredos: () => ({ data: { webhook_token: TOKEN, chave_api: 'k', ambiente: 'producao' }, error: null }),
          fn_pagamento_confirmar: () => ({ data: true, error: null }),
        },
      },
    );
    const avisar = vi.fn(async (_pedido: unknown) => ({ ok: true }));
    const deps: DepsWebhook = {
      svc: b.svc as never,
      getPayment: vi.fn(async () => ({ id: 'pay-1', status: 'RECEIVED', value: 200 })) as never,
      getInvoice: vi.fn() as never,
      avisar,
      agora: () => AGORA,
    };
    const req = new Request(`https://fn.local/asaas-webhook?c=${CLINICA}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'asaas-access-token': TOKEN },
      body: JSON.stringify({ id: 'evt-1', event: 'PAYMENT_RECEIVED', payment: { id: 'pay-1' } }),
    });
    return { deps, req, avisar };
  }

  it('primeira confirmação: manda o recibo', async () => {
    const { deps, req, avisar } = webhook('pendente');
    const r = await processarWebhook(req, deps);
    expect(r.status).toBe(200);
    expect(avisar).toHaveBeenCalledTimes(1);
    expect(avisar.mock.calls[0][0]).toMatchObject({ para: 'carla@exemplo.com', modelo: 'recibo', chave: 'recibo:tx-1' });
  });

  it('transação já confirmada: não manda de novo', async () => {
    const { deps, req, avisar } = webhook('confirmado');
    await processarWebhook(req, deps);
    expect(avisar).not.toHaveBeenCalled();
  });

  it('erro no e-mail não vira 500 (o Asaas reenviaria um pagamento já gravado)', async () => {
    const { deps, req, avisar } = webhook('pendente');
    avisar.mockRejectedValueOnce(new Error('Resend fora do ar'));
    const r = await processarWebhook(req, deps);
    expect(r.status).toBe(200);
  });
});

describe('boas-vindas ao Lembrê (conta criada pela própria cliente)', () => {
  it('fala do sistema e leva a conhecer as clínicas', async () => {
    const { svc } = banco();
    const pedido = await pedidoBoasVindasConta(svc as never, 'cli-1', link);
    expect(pedido).toEqual({
      para: 'carla@exemplo.com',
      modelo: 'boas_vindas_conta',
      dados: { nome: 'Carla', linkClinicas: 'https://lembre.app.br/clinicas' },
      chave: 'boas-vindas-conta:cli-1',
    });
    expect(validarDados('boas_vindas_conta', pedido!.dados).ok).toBe(true);
  });

  it.each([
    ['conta da equipe', 'prof-1'],
    ['conta que não existe', 'ninguem'],
  ])('%s: nada sai', async (_caso, id) => {
    const { svc } = banco();
    expect(await pedidoBoasVindasConta(svc as never, id, link)).toBeNull();
  });
});

describe('boas-vindas da clínica', () => {
  const vinculo = (origem: string) => ({ clinica_clientes: [{ clinica_id: CLINICA, cliente_id: 'cli-1', origem }] });

  it('aceitou o pedido da clínica (convite): com o link de agendar', async () => {
    const { svc } = banco(vinculo('convite'));
    const pedido = await pedidoBoasVindasCliente(svc as never, CLINICA, 'cli-1', link);
    expect(pedido).toEqual({
      para: 'carla@exemplo.com',
      modelo: 'boas_vindas_cliente',
      dados: {
        nomeCliente: 'Carla',
        clinica: 'Espaço Bella',
        endereco: 'Rua das Flores, 10',
        linkAgendar: 'https://lembre.app.br/c/espaco-bella',
      },
      chave: `boas-vindas-cliente:${CLINICA}:cli-1`,
      responderPara: 'contato@bella.com.br',
    });
    expect(validarDados('boas_vindas_cliente', pedido!.dados).ok).toBe(true);
  });

  it('cadastrada pela equipe: leva a criar a senha', async () => {
    const { svc } = banco(vinculo('cadastro_clinica'));
    const pedido = await pedidoBoasVindasCliente(svc as never, CLINICA, 'cli-1', link);
    expect(pedido?.dados).toMatchObject({ linkCriarSenha: 'https://lembre.app.br/esqueci-senha' });
  });

  // Auditoria 12/12, V6: o botão abre direto a tela de criar senha.
  it('cadastrada pela equipe: com o link de criar senha gerado para o e-mail dela', async () => {
    const { svc } = banco(vinculo('cadastro_clinica'));
    const linkSenha = vi.fn(async () => LINK_SENHA);
    const pedido = await pedidoBoasVindasCliente(svc as never, CLINICA, 'cli-1', link, linkSenha);
    expect(linkSenha).toHaveBeenCalledWith('carla@exemplo.com');
    expect(pedido?.dados).toMatchObject({ linkCriarSenha: LINK_SENHA });
  });

  it('sem e-mail de verdade (@importado.invalid): não gera link', async () => {
    const { svc, tabelas } = banco(vinculo('cadastro_clinica'));
    tabelas.perfis.find((p) => p.id === 'cli-1')!.email = 'sem-email.abc@importado.invalid';
    const linkSenha = vi.fn(async () => LINK_SENHA);
    await pedidoBoasVindasCliente(svc as never, CLINICA, 'cli-1', link, linkSenha);
    expect(linkSenha).not.toHaveBeenCalled();
  });

  it.each([
    // Entrou sozinha e agendou: já recebeu a do Lembrê e a confirmação.
    ['primeiro agendamento pela página (proprio)', vinculo('proprio')],
    ['vínculo antigo (legado)', vinculo('legado')],
    ['vínculo criado pelo servidor', vinculo('servidor')],
    ['sem vínculo', {}],
  ])('%s: nada sai', async (_caso, extra) => {
    const { svc } = banco(extra);
    expect(await pedidoBoasVindasCliente(svc as never, CLINICA, 'cli-1', link)).toBeNull();
  });
});

// Auditoria 12/12, V6: profissional ou admin adicionado pela clínica recebe
// o convite com o link de criar a senha (a conta nasce sem confirmação).
describe('convite da equipe', () => {
  it('profissional: para ela, com a clínica, o acesso e o link de criar senha', async () => {
    const { svc } = banco();
    const linkSenha = vi.fn(async () => LINK_SENHA);
    const pedido = await pedidoConviteEquipe(svc as never, CLINICA, 'prof-1', link, linkSenha);
    expect(linkSenha).toHaveBeenCalledWith('julia@bella.com.br');
    expect(pedido).toEqual({
      para: 'julia@bella.com.br',
      modelo: 'convite_equipe',
      dados: { nome: 'Júlia', clinica: 'Espaço Bella', acesso: 'Profissional', linkCriarSenha: LINK_SENHA },
      chave: `convite-equipe:${CLINICA}:prof-1`,
      responderPara: 'contato@bella.com.br',
    });
    expect(validarDados('convite_equipe', pedido!.dados).ok).toBe(true);
  });

  it('admin: acesso de administração', async () => {
    const { svc } = banco();
    const pedido = await pedidoConviteEquipe(svc as never, CLINICA, 'adm-1', link, async () => LINK_SENHA);
    expect(pedido?.dados).toMatchObject({ acesso: 'Administração' });
  });

  it('sem o link (Auth fora do ar): o botão leva ao "Esqueci a senha"', async () => {
    const { svc } = banco();
    const pedido = await pedidoConviteEquipe(svc as never, CLINICA, 'prof-1', link, async () => null);
    expect(pedido?.dados).toMatchObject({ linkCriarSenha: 'https://lembre.app.br/esqueci-senha' });
  });

  it('fora da equipe ou sem e-mail: nada sai', async () => {
    const { svc } = banco();
    expect(await pedidoConviteEquipe(svc as never, CLINICA, 'cli-1', link, async () => LINK_SENHA)).toBeNull();
    expect(await pedidoConviteEquipe(svc as never, CLINICA, 'adm-2', link, async () => LINK_SENHA)).toBeNull();
  });
});

describe('link do Auth (gerarLinkAuth)', () => {
  const comAuth = (generateLink: ReturnType<typeof vi.fn>) => ({ auth: { admin: { generateLink } } }) as never;

  it('criar senha: link de recuperação para a tela de criar senha', async () => {
    const generateLink = vi.fn(async () => ({ data: { properties: { action_link: LINK_SENHA } }, error: null }));
    const r = await gerarLinkAuth(comAuth(generateLink), { tipo: 'recovery', email: 'julia@bella.com.br', destino: link('/redefinir-senha?convite=1') });
    expect(r).toBe(LINK_SENHA);
    expect(generateLink).toHaveBeenCalledWith({
      type: 'recovery',
      email: 'julia@bella.com.br',
      options: { redirectTo: 'https://lembre.app.br/redefinir-senha?convite=1' },
    });
  });

  it('confirmação do dono: link de cadastro com a senha que ele escolheu (o Auth não a apaga)', async () => {
    const generateLink = vi.fn(async () => ({ data: { properties: { action_link: LINK_SENHA } }, error: null }));
    await gerarLinkAuth(comAuth(generateLink), { tipo: 'signup', email: 'dono@x.com', senha: 'segredo123', destino: link('/admin/boas-vindas') });
    expect(generateLink).toHaveBeenCalledWith({
      type: 'signup',
      email: 'dono@x.com',
      password: 'segredo123',
      options: { redirectTo: 'https://lembre.app.br/admin/boas-vindas' },
    });
  });

  it('erro ou exceção do Auth: null, sem derrubar quem chamou', async () => {
    const comErro = vi.fn(async () => ({ data: null, error: { message: 'User not found' } }));
    expect(await gerarLinkAuth(comAuth(comErro), { tipo: 'recovery', email: 'x@x.com', destino: link('/') })).toBeNull();
    const lanca = vi.fn(async () => { throw new Error('rede'); });
    expect(await gerarLinkAuth(comAuth(lanca), { tipo: 'recovery', email: 'x@x.com', destino: link('/') })).toBeNull();
  });
});

describe('confirmação de agendamento', () => {
  const ag = (extra: Record<string, unknown> = {}) => ({
    agendamentos: [
      {
        id: AG,
        clinica_id: CLINICA,
        cliente_id: 'cli-1',
        profissional_id: 'prof-1',
        servico_id: 'srv-1',
        data_hora: '2026-12-15T17:30:00+00:00',
        status: 'confirmado',
        ...extra,
      },
    ],
  });

  it('horário futuro confirmado: e-mail para a cliente com profissional, endereço e chave do horário', async () => {
    const { svc } = banco(ag());
    const pedido = await pedidoConfirmacao(svc as never, AG, AGORA, link);
    expect(pedido).toEqual({
      para: 'carla@exemplo.com',
      modelo: 'agendamento_confirmado',
      dados: {
        nomeCliente: 'Carla',
        clinica: 'Espaço Bella',
        servico: 'Limpeza de pele',
        profissional: 'Júlia Lima',
        inicio: '2026-12-15T17:30:00.000Z',
        endereco: 'Rua das Flores, 10',
        linkAgendamentos: 'https://lembre.app.br/agenda',
      },
      chave: `confirmacao:${AG}:${Date.parse('2026-12-15T17:30:00Z')}`,
      responderPara: 'contato@bella.com.br',
    });
    expect(validarDados('agendamento_confirmado', pedido!.dados).ok).toBe(true);
  });

  it.each([
    ['ainda pendente', { status: 'pendente' }],
    ['cancelado', { status: 'cancelado' }],
    ['horário que já passou', { data_hora: '2026-12-08T14:00:00+00:00' }],
  ])('%s: nada sai', async (_caso, extra) => {
    const { svc } = banco(ag(extra));
    expect(await pedidoConfirmacao(svc as never, AG, AGORA, link)).toBeNull();
  });
});

describe('reagendamento', () => {
  const ANTES = '2026-12-12T13:00:00.000Z';
  const ag = (extra: Record<string, unknown> = {}) => ({
    agendamentos: [
      {
        id: AG,
        clinica_id: CLINICA,
        cliente_id: 'cli-1',
        profissional_id: 'prof-1',
        servico_id: 'srv-1',
        data_hora: '2026-12-15T17:30:00+00:00',
        status: 'pendente',
        ...extra,
      },
    ],
  });

  it('horário novo no futuro: e-mail com a data anterior e a nova, chave do novo horário', async () => {
    const { svc } = banco(ag());
    const pedido = await pedidoReagendamento(svc as never, AG, ANTES, AGORA, link);
    expect(pedido).toEqual({
      para: 'carla@exemplo.com',
      modelo: 'agendamento_reagendado',
      dados: {
        nomeCliente: 'Carla',
        clinica: 'Espaço Bella',
        servico: 'Limpeza de pele',
        profissional: 'Júlia Lima',
        anterior: ANTES,
        inicio: '2026-12-15T17:30:00.000Z',
        endereco: 'Rua das Flores, 10',
        linkAgendamentos: 'https://lembre.app.br/agenda',
      },
      chave: `reagendamento:${AG}:${Date.parse('2026-12-15T17:30:00Z')}`,
      responderPara: 'contato@bella.com.br',
    });
    expect(validarDados('agendamento_reagendado', pedido!.dados).ok).toBe(true);
  });

  it.each(['reservado', 'pendente', 'confirmado'])('status %s: sai', async (status) => {
    const { svc } = banco(ag({ status }));
    expect(await pedidoReagendamento(svc as never, AG, ANTES, AGORA, link)).not.toBeNull();
  });

  it.each([
    ['cancelado', { status: 'cancelado' }, ANTES],
    ['concluído', { status: 'concluido' }, ANTES],
    ['horário novo que já passou', { data_hora: '2026-12-08T14:00:00+00:00' }, ANTES],
    ['data anterior inválida', {}, 'ontem'],
    ['mesma data de antes', {}, '2026-12-15T17:30:00.000Z'],
  ])('%s: nada sai', async (_caso, extra, anterior) => {
    const { svc } = banco(ag(extra));
    expect(await pedidoReagendamento(svc as never, AG, anterior, AGORA, link)).toBeNull();
  });
});

describe('fim do teste', () => {
  const trial = (linhas: Record<string, unknown>[]) => ({ assinaturas_clinicas: linhas.map((l) => ({ status: 'trial', ...l })) });

  it('dias entre datas', () => {
    expect(diasEntre('2026-12-08', '2026-12-11')).toBe(3);
    expect(diasEntre('2026-12-31', '2027-01-01')).toBe(1);
  });

  it('avisa 3 e 1 dia antes, no dia de São Paulo, um e-mail por admin', async () => {
    // 12/12 02h UTC ainda é 11/12 em São Paulo: faltam 3 dias.
    const { svc } = banco(trial([{ clinica_id: CLINICA, trial_ate: '2026-12-12T02:00:00+00:00', gateway_subscription_id: null }]));
    const pedidos = await pedidosTrialAcabando(svc as never, AGORA, link);
    expect(pedidos).toEqual([
      {
        para: 'ana@bella.com.br',
        modelo: 'trial_acabando',
        dados: {
          nome: 'Ana',
          clinica: 'Espaço Bella',
          trialAte: '2026-12-11',
          diasRestantes: 3,
          linkAssinatura: 'https://lembre.app.br/admin/assinatura/planos',
        },
        chave: `trial:${CLINICA}:2026-12-11:3:adm-1`,
      },
    ]);
  });

  it.each([
    ['faltam 2 dias', { trial_ate: '2026-12-10T12:00:00+00:00' }],
    ['já escolheu plano', { trial_ate: '2026-12-11T12:00:00+00:00', gateway_subscription_id: 'sub_1' }],
    ['sem data de fim', { trial_ate: null }],
  ])('%s: nada sai', async (_caso, extra) => {
    const { svc } = banco(trial([{ clinica_id: CLINICA, gateway_subscription_id: null, ...extra }]));
    expect(await pedidosTrialAcabando(svc as never, AGORA, link)).toEqual([]);
  });
});

describe('retorno e sentimos sua falta (12.1 e 12.2)', () => {
  const CONTATO = '77777777-8888-4999-8aaa-bbbbbbbbbbbb';
  const base = (contato: Record<string, unknown>, vinculo: Record<string, unknown> = {}) => {
    const r = banco({
      retornos_contatos: [
        { id: CONTATO, clinica_id: CLINICA, cliente_id: 'cli-1', agendamento_id: AG, servico_id: 'srv-1', ...contato },
      ],
      clinica_clientes: [
        { clinica_id: CLINICA, cliente_id: 'cli-1', recebe_retorno: true, retorno_token: 'tok-1', ...vinculo },
      ],
      agendamentos: [{ id: AG, clinica_id: CLINICA, data_hora: '2026-08-18T17:00:00+00:00' }],
    });
    r.tabelas.servicos[0].retorno_dias = 120;
    return r;
  };

  it('retorno: o serviço, o prazo, o link do serviço na clínica e o de parar', async () => {
    const { svc } = base({ tipo: 'retorno' });
    expect(await pedidoRetornoCliente(svc as never, CONTATO, link)).toEqual({
      para: 'carla@exemplo.com',
      modelo: 'retorno_procedimento',
      dados: {
        nomeCliente: 'Carla',
        clinica: 'Espaço Bella',
        servico: 'Limpeza de pele',
        feitoEm: '2026-08-18T17:00:00.000Z',
        retornoDias: 120,
        linkAgendar: 'https://lembre.app.br/c/espaco-bella/servico-detalhes?id=srv-1',
        linkParar: 'https://lembre.app.br/retorno/parar/tok-1',
      },
      chave: `retorno:${CONTATO}`,
      responderPara: 'contato@bella.com.br',
    });
  });

  it('sumida: a última visita e o link da clínica', async () => {
    const { svc } = base({ tipo: 'sumida' });
    const pedido = await pedidoRetornoCliente(svc as never, CONTATO, link);
    expect(pedido?.modelo).toBe('sentimos_sua_falta');
    expect(pedido?.dados).toEqual({
      nomeCliente: 'Carla',
      clinica: 'Espaço Bella',
      ultimaVisita: '2026-08-18T17:00:00.000Z',
      linkAgendar: 'https://lembre.app.br/c/espaco-bella',
      linkParar: 'https://lembre.app.br/retorno/parar/tok-1',
    });
    expect(pedido?.chave).toBe(`sumida:${CONTATO}`);
  });

  it('parou de receber, sem vínculo, sem e-mail ou contato que não existe: nada sai', async () => {
    expect(await pedidoRetornoCliente(base({ tipo: 'retorno' }, { recebe_retorno: false }).svc as never, CONTATO, link)).toBeNull();
    expect(await pedidoRetornoCliente(base({ tipo: 'retorno' }, { cliente_id: 'outra' }).svc as never, CONTATO, link)).toBeNull();
    const semEmail = base({ tipo: 'retorno' });
    semEmail.tabelas.perfis.find((p) => p.id === 'cli-1')!.email = null;
    expect(await pedidoRetornoCliente(semEmail.svc as never, CONTATO, link)).toBeNull();
    expect(await pedidoRetornoCliente(base({ tipo: 'retorno' }).svc as never, AG, link)).toBeNull();
  });

  it('serviço sem prazo de retorno: o e-mail de retorno não sai', async () => {
    const r = base({ tipo: 'retorno' });
    r.tabelas.servicos[0].retorno_dias = null;
    expect(await pedidoRetornoCliente(r.svc as never, CONTATO, link)).toBeNull();
  });
});

describe('parabéns de aniversário (12.3)', () => {
  const ENVIO = '12121212-3434-4565-8787-909090909090';
  const base = (envio: Record<string, unknown> = {}, vinculo: Record<string, unknown> = {}) =>
    banco({
      aniversarios_envios: [
        { id: ENVIO, clinica_id: CLINICA, cliente_id: 'cli-1', canal: 'app', cupom_id: 'cup-1', ...envio },
      ],
      clinica_clientes: [
        { clinica_id: CLINICA, cliente_id: 'cli-1', recebe_retorno: true, retorno_token: 'tok-1', ...vinculo },
      ],
      cupons_clinica: [{ id: 'cup-1', codigo: 'ANIVERCARLA7KX', tipo: 'percentual', valor: 10, fim: '2027-01-19' }],
    });

  it('o texto do presente, como o banco escreve', () => {
    expect(textoPresente('percentual', 10)).toBe('10% de desconto');
    expect(textoPresente('percentual', 12.5)).toBe('12,5% de desconto');
    expect(textoPresente('reais', 25.5)).toBe('R$ 25,50 de desconto');
  });

  it('com presente: o código, o desconto, a validade e o link da clínica com o cupom', async () => {
    const { svc } = base();
    expect(await pedidoParabensCliente(svc as never, ENVIO, link)).toEqual({
      para: 'carla@exemplo.com',
      modelo: 'parabens_aniversario',
      dados: {
        nomeCliente: 'Carla',
        clinica: 'Espaço Bella',
        codigo: 'ANIVERCARLA7KX',
        desconto: '10% de desconto',
        validade: '2027-01-19',
        linkAgendar: 'https://lembre.app.br/c/espaco-bella?cupom=ANIVERCARLA7KX',
        linkParar: 'https://lembre.app.br/retorno/parar/tok-1',
      },
      chave: `parabens:${ENVIO}`,
      responderPara: 'contato@bella.com.br',
    });
  });

  it('sem presente: só os parabéns e o link da clínica', async () => {
    const { svc } = base({ cupom_id: null });
    const pedido = await pedidoParabensCliente(svc as never, ENVIO, link);
    expect(pedido?.dados).toEqual({
      nomeCliente: 'Carla',
      clinica: 'Espaço Bella',
      linkAgendar: 'https://lembre.app.br/c/espaco-bella',
      linkParar: 'https://lembre.app.br/retorno/parar/tok-1',
    });
  });

  it('pelo WhatsApp, parou de receber, sem e-mail ou envio que não existe: nada sai', async () => {
    expect(await pedidoParabensCliente(base({ canal: 'whatsapp' }).svc as never, ENVIO, link)).toBeNull();
    expect(await pedidoParabensCliente(base({}, { recebe_retorno: false }).svc as never, ENVIO, link)).toBeNull();
    const semEmail = base();
    semEmail.tabelas.perfis.find((p) => p.id === 'cli-1')!.email = null;
    expect(await pedidoParabensCliente(semEmail.svc as never, ENVIO, link)).toBeNull();
    expect(await pedidoParabensCliente(base().svc as never, AG, link)).toBeNull();
  });
});

describe('orientações pós-procedimento (14.4)', () => {
  const ORI = '45454545-6767-4898-8a8a-bcbcbcbcbcbc';
  const base = (o: Record<string, unknown> = {}) =>
    banco({
      orientacoes_enviadas: [
        {
          id: ORI, clinica_id: CLINICA, cliente_id: 'cli-1', clinica_nome: 'Espaço Bella antigo',
          servico_nome: 'Limpeza de pele', profissional_nome: 'Júlia Lima',
          data_atendimento: '2026-12-21T01:30:00+00:00', titulo: 'Cuidados após a limpeza', ...o,
        },
      ],
    });

  it('o título, o serviço, a profissional, o dia em São Paulo e o link das orientações', async () => {
    expect(await pedidoOrientacoesCliente(base().svc as never, ORI, link)).toEqual({
      para: 'carla@exemplo.com',
      modelo: 'orientacoes_pos',
      dados: {
        nomeCliente: 'Carla',
        clinica: 'Espaço Bella',
        titulo: 'Cuidados após a limpeza',
        servico: 'Limpeza de pele',
        profissional: 'Júlia Lima',
        data: '2026-12-20',
        linkVer: `https://lembre.app.br/minhas-orientacoes/${ORI}`,
      },
      chave: `orientacoes:${ORI}`,
      responderPara: 'contato@bella.com.br',
    });
  });

  it('sem serviço, profissional e data: só o que existe', async () => {
    const pedido = await pedidoOrientacoesCliente(
      base({ servico_nome: null, profissional_nome: null, data_atendimento: null }).svc as never, ORI, link);
    expect(pedido?.dados).toEqual({
      nomeCliente: 'Carla',
      clinica: 'Espaço Bella',
      titulo: 'Cuidados após a limpeza',
      linkVer: `https://lembre.app.br/minhas-orientacoes/${ORI}`,
    });
  });

  it('conta importada, sem e-mail ou envio que não existe: nada sai', async () => {
    const importada = base();
    importada.tabelas.perfis.find((p) => p.id === 'cli-1')!.email = 'sem-email.x@importado.invalid';
    expect(await pedidoOrientacoesCliente(importada.svc as never, ORI, link)).toBeNull();
    const semEmail = base();
    semEmail.tabelas.perfis.find((p) => p.id === 'cli-1')!.email = null;
    expect(await pedidoOrientacoesCliente(semEmail.svc as never, ORI, link)).toBeNull();
    expect(await pedidoOrientacoesCliente(base().svc as never, AG, link)).toBeNull();
  });
});

describe('lembrete de avaliar (12.5)', () => {
  const base = (convite: Record<string, unknown> = {}, extra: Record<string, Record<string, unknown>[]> = {}) =>
    banco({
      avaliacoes_convites: [
        {
          agendamento_id: AG, clinica_id: CLINICA, cliente_id: 'cli-1',
          lembrete_em: '2026-12-23T12:10:00+00:00', lembrete_email: true, ...convite,
        },
      ],
      agendamentos: [
        { id: AG, clinica_id: CLINICA, cliente_id: 'cli-1', profissional_id: 'prof-1', servico_id: 'srv-1',
          data_hora: '2026-12-21T01:30:00+00:00', status: 'concluido' },
      ],
      avaliacoes: [],
      ...extra,
    });

  it('o serviço, a profissional, o dia em São Paulo e o link da avaliação', async () => {
    expect(await pedidoAvaliacaoLembrete(base().svc as never, AG, link)).toEqual({
      para: 'carla@exemplo.com',
      modelo: 'avaliacao_lembrete',
      dados: {
        nomeCliente: 'Carla',
        clinica: 'Espaço Bella',
        servico: 'Limpeza de pele',
        profissional: 'Júlia Lima',
        data: '2026-12-20',
        linkAvaliar: `https://lembre.app.br/avaliar-atendimento?id=${AG}`,
      },
      chave: `avaliacao_lembrete:${AG}`,
      responderPara: 'contato@bella.com.br',
    });
  });

  it('sem o lembrete marcado pelo banco, já avaliado ou conta importada: nada sai', async () => {
    expect(await pedidoAvaliacaoLembrete(base({ lembrete_em: null }).svc as never, AG, link)).toBeNull();
    expect(await pedidoAvaliacaoLembrete(base({ lembrete_email: false }).svc as never, AG, link)).toBeNull();
    expect(
      await pedidoAvaliacaoLembrete(base({}, { avaliacoes: [{ id: 'av-1', agendamento_id: AG, nota: 5 }] }).svc as never, AG, link),
    ).toBeNull();
    const importada = base();
    importada.tabelas.perfis.find((p) => p.id === 'cli-1')!.email = 'sem-email.x@importado.invalid';
    expect(await pedidoAvaliacaoLembrete(importada.svc as never, AG, link)).toBeNull();
    expect(await pedidoAvaliacaoLembrete(base().svc as never, CLINICA, link)).toBeNull();
  });
});

describe('orçamento enviado (11.2)', () => {
  const ORC = '99999999-aaaa-4bbb-8ccc-dddddddddddd';
  const base = (orc: Record<string, unknown> = {}) =>
    banco({
      orcamentos: [
        {
          id: ORC,
          clinica_id: CLINICA,
          cliente_id: 'cli-1',
          profissional_id: 'prof-1',
          status: 'enviado',
          total: 998.1,
          validade: '2026-12-31',
          sinal_percentual: 30,
          token: 'tok-orc',
          ultimo_envio_em: '2026-12-16T13:00:00+00:00',
          ...orc,
        },
      ],
    });

  it('total, validade, sinal, a profissional e o link do token, em nome da clínica', async () => {
    const { svc } = base();
    expect(await pedidoOrcamentoEnviado(svc as never, ORC, link)).toEqual({
      para: 'carla@exemplo.com',
      modelo: 'orcamento_enviado',
      dados: {
        nomeCliente: 'Carla',
        clinica: 'Espaço Bella',
        profissional: 'Júlia Lima',
        total: 998.1,
        validade: '2026-12-31',
        sinalPercentual: 30,
        linkOrcamento: 'https://lembre.app.br/orcamento/tok-orc',
      },
      // Reenviar é outro e-mail.
      chave: `orcamento:${ORC}:${Date.parse('2026-12-16T13:00:00Z')}`,
      responderPara: 'contato@bella.com.br',
    });
  });

  it('sem sinal e sem profissional: os campos ficam de fora', async () => {
    const { svc } = base({ sinal_percentual: null, profissional_id: null });
    const pedido = await pedidoOrcamentoEnviado(svc as never, ORC, link);
    expect(pedido?.dados).not.toHaveProperty('sinalPercentual');
    expect(pedido?.dados).not.toHaveProperty('profissional');
  });

  it('rascunho, já respondido, sem e-mail ou orçamento que não existe: nada sai', async () => {
    for (const status of ['rascunho', 'aprovado', 'recusado', 'cancelado', 'vencido']) {
      expect(await pedidoOrcamentoEnviado(base({ status }).svc as never, ORC, link)).toBeNull();
    }
    const semEmail = base();
    semEmail.tabelas.perfis.find((p) => p.id === 'cli-1')!.email = null;
    expect(await pedidoOrcamentoEnviado(semEmail.svc as never, ORC, link)).toBeNull();
    expect(await pedidoOrcamentoEnviado(base().svc as never, AG, link)).toBeNull();
  });
});

describe('orçamento perto de vencer (11.2, PR C3)', () => {
  const ORC = '99999999-aaaa-4bbb-8ccc-eeeeeeeeeeee';
  const base = (orc: Record<string, unknown> = {}) =>
    banco({
      orcamentos: [
        {
          id: ORC,
          clinica_id: CLINICA,
          cliente_id: 'cli-1',
          status: 'enviado',
          total: 998.1,
          validade: '2026-12-31',
          sinal_percentual: 30,
          token: 'tok-orc',
          lembrete_enviado_em: '2026-12-29T12:05:00+00:00',
          ...orc,
        },
      ],
    });

  it('sem resposta: total, validade e o link do token, em nome da clínica, um por orçamento', async () => {
    const { svc } = base();
    expect(await pedidoOrcamentoVencendo(svc as never, ORC, link)).toEqual({
      para: 'carla@exemplo.com',
      modelo: 'orcamento_vencendo',
      dados: {
        nomeCliente: 'Carla',
        clinica: 'Espaço Bella',
        total: 998.1,
        validade: '2026-12-31',
        linkOrcamento: 'https://lembre.app.br/orcamento/tok-orc',
      },
      chave: `orcamento_vencendo:${ORC}`,
      responderPara: 'contato@bella.com.br',
    });
  });

  it('aguardando o pagamento online: o quanto falta (o sinal; sem sinal, o total)', async () => {
    const comSinal = await pedidoOrcamentoVencendo(base({ status: 'aguardando_pagamento' }).svc as never, ORC, link);
    expect(comSinal?.dados).toMatchObject({ pagarOnline: 299.43 });
    const semSinal = await pedidoOrcamentoVencendo(
      base({ status: 'aguardando_pagamento', sinal_percentual: null }).svc as never,
      ORC,
      link,
    );
    expect(semSinal?.dados).toMatchObject({ pagarOnline: 998.1 });
  });

  it('sem o lembrete marcado pelo banco, respondido, sem e-mail ou que não existe: nada sai', async () => {
    expect(await pedidoOrcamentoVencendo(base({ lembrete_enviado_em: null }).svc as never, ORC, link)).toBeNull();
    for (const status of ['rascunho', 'aprovado', 'recusado', 'cancelado', 'vencido']) {
      expect(await pedidoOrcamentoVencendo(base({ status }).svc as never, ORC, link)).toBeNull();
    }
    const semEmail = base();
    semEmail.tabelas.perfis.find((p) => p.id === 'cli-1')!.email = null;
    expect(await pedidoOrcamentoVencendo(semEmail.svc as never, ORC, link)).toBeNull();
    expect(await pedidoOrcamentoVencendo(base().svc as never, AG, link)).toBeNull();
  });
});

describe('send-email com tarefa (chamada pelo banco)', () => {
  const deps = (svc: unknown, fetchFalso: ReturnType<typeof vi.fn>) => ({
    segredos: { cronSecret: 'segredo-cron' },
    envio: { apiKey: 're_teste', remetente: 'naoresponda@lembre.app.br', fetch: fetchFalso as never },
    svc: svc as never,
    linkApp: link,
    agora: () => AGORA,
  });
  const pedido = (corpo: unknown) =>
    new Request('https://x/send-email', {
      method: 'POST',
      headers: { 'x-cron-secret': 'segredo-cron', 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });

  it('agendamento_confirmado: lê o agendamento e envia', async () => {
    const fetchFalso = vi.fn(async () => new Response('{"id":"em_1"}', { status: 200 }));
    const { svc } = banco({
      agendamentos: [
        {
          id: AG,
          clinica_id: CLINICA,
          cliente_id: 'cli-1',
          profissional_id: 'prof-1',
          servico_id: 'srv-1',
          data_hora: '2026-12-15T17:30:00+00:00',
          status: 'confirmado',
        },
      ],
    });
    const r = await processarEmail(pedido({ tarefa: 'agendamento_confirmado', agendamentoId: AG }), deps(svc, fetchFalso));
    expect(await r.json()).toEqual({ ok: true, enviados: 1, pulados: 0, falhas: 0 });
    const corpo = JSON.parse(String((fetchFalso.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.to).toEqual(['carla@exemplo.com']);
    expect(corpo.from).toBe('"Espaço Bella via Lembrê" <naoresponda@lembre.app.br>');
  });

  it('agendamento_reagendado: lê o agendamento, usa a data anterior do pedido e envia', async () => {
    const fetchFalso = vi.fn(async () => new Response('{"id":"em_9"}', { status: 200 }));
    const { svc } = banco({
      agendamentos: [
        {
          id: AG,
          clinica_id: CLINICA,
          cliente_id: 'cli-1',
          profissional_id: 'prof-1',
          servico_id: 'srv-1',
          data_hora: '2026-12-15T17:30:00+00:00',
          status: 'confirmado',
        },
      ],
    });
    const r = await processarEmail(
      pedido({ tarefa: 'agendamento_reagendado', agendamentoId: AG, anteriorEm: '2026-12-12T13:00:00+00:00' }),
      deps(svc, fetchFalso),
    );
    expect(await r.json()).toEqual({ ok: true, enviados: 1, pulados: 0, falhas: 0 });
    const corpo = JSON.parse(String((fetchFalso.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.subject).toBe('Reagendamento realizado: Limpeza de pele em 15/12');
    expect(corpo.text).toContain('Data anterior: sábado, 12/12/2026 às 10:00');
    // Sem id válido: recusa.
    const ruim = await processarEmail(pedido({ tarefa: 'agendamento_reagendado', agendamentoId: 'x', anteriorEm: 'y' }), deps(svc, fetchFalso));
    expect(ruim.status).toBe(400);
  });

  it('boas_vindas_cliente: lê o vínculo e envia', async () => {
    const fetchFalso = vi.fn(async () => new Response('{"id":"em_3"}', { status: 200 }));
    const CLIENTE = '44444444-5555-4666-8777-888888888888';
    const { svc, tabelas } = banco({ clinica_clientes: [{ clinica_id: CLINICA, cliente_id: CLIENTE, origem: 'convite' }] });
    tabelas.perfis.push({ id: CLIENTE, nome_completo: 'Duda Reis', email: 'duda@exemplo.com' });
    const r = await processarEmail(
      pedido({ tarefa: 'boas_vindas_cliente', clinicaId: CLINICA, clienteId: CLIENTE }),
      deps(svc, fetchFalso),
    );
    expect(await r.json()).toEqual({ ok: true, enviados: 1, pulados: 0, falhas: 0 });
    expect((await processarEmail(pedido({ tarefa: 'boas_vindas_cliente', clinicaId: CLINICA }), deps(svc, fetchFalso))).status).toBe(400);
  });

  it('boas_vindas_conta: sai em nome do Lembrê, não de uma clínica', async () => {
    const fetchFalso = vi.fn(async () => new Response('{"id":"em_4"}', { status: 200 }));
    const USUARIO = '55555555-6666-4777-8888-999999999999';
    const { svc, tabelas } = banco();
    tabelas.perfis.push({ id: USUARIO, nome_completo: 'Duda Reis', email: 'duda@exemplo.com', tipo: 'cliente' });
    const r = await processarEmail(pedido({ tarefa: 'boas_vindas_conta', usuarioId: USUARIO }), deps(svc, fetchFalso));
    expect(await r.json()).toEqual({ ok: true, enviados: 1, pulados: 0, falhas: 0 });
    const corpo = JSON.parse(String((fetchFalso.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.from).toBe('"Lembrê" <naoresponda@lembre.app.br>');
    expect(corpo.subject).toBe('Boas-vindas ao Lembrê');
    expect((await processarEmail(pedido({ tarefa: 'boas_vindas_conta', usuarioId: 'x' }), deps(svc, fetchFalso))).status).toBe(400);
  });

  it('convite_equipe: gera o link para o e-mail dela e envia em nome do Lembrê', async () => {
    const fetchFalso = vi.fn(async () => new Response('{"id":"em_5"}', { status: 200 }));
    const PROF = '66666666-7777-4888-8999-aaaaaaaaaaaa';
    const { svc, tabelas } = banco();
    tabelas.perfis.push({ id: PROF, nome_completo: 'Lia Prado', email: 'lia@bella.com.br' });
    tabelas.profissional_clinicas.push({ profissional_id: PROF, clinica_id: CLINICA, papel: 'profissional', ativo: true });
    const linkSenha = vi.fn(async () => LINK_SENHA);
    const r = await processarEmail(
      pedido({ tarefa: 'convite_equipe', clinicaId: CLINICA, usuarioId: PROF }),
      { ...deps(svc, fetchFalso), linkSenha },
    );
    expect(await r.json()).toEqual({ ok: true, enviados: 1, pulados: 0, falhas: 0 });
    expect(linkSenha).toHaveBeenCalledWith('lia@bella.com.br');
    const corpo = JSON.parse(String((fetchFalso.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.from).toBe('"Lembrê" <naoresponda@lembre.app.br>');
    expect(corpo.text).toContain(LINK_SENHA);
    expect((await processarEmail(pedido({ tarefa: 'convite_equipe', clinicaId: CLINICA }), deps(svc, fetchFalso))).status).toBe(400);
  });

  it('retorno_cliente: lê o contato e envia em nome da clínica', async () => {
    const fetchFalso = vi.fn(async () => new Response('{"id":"em_6"}', { status: 200 }));
    const CONTATO = '88888888-9999-4aaa-8bbb-cccccccccccc';
    const { svc, tabelas } = banco({
      retornos_contatos: [
        { id: CONTATO, clinica_id: CLINICA, cliente_id: 'cli-1', tipo: 'sumida', agendamento_id: AG, servico_id: 'srv-1' },
      ],
      clinica_clientes: [{ clinica_id: CLINICA, cliente_id: 'cli-1', recebe_retorno: true, retorno_token: 'tok-1' }],
      agendamentos: [{ id: AG, clinica_id: CLINICA, data_hora: '2026-09-02T17:00:00+00:00' }],
    });
    expect(tabelas.retornos_contatos).toHaveLength(1);
    const r = await processarEmail(pedido({ tarefa: 'retorno_cliente', contatoId: CONTATO }), deps(svc, fetchFalso));
    expect(await r.json()).toEqual({ ok: true, enviados: 1, pulados: 0, falhas: 0 });
    const corpo = JSON.parse(String((fetchFalso.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.from).toBe('"Espaço Bella via Lembrê" <naoresponda@lembre.app.br>');
    expect(corpo.subject).toBe('Sentimos sua falta: Espaço Bella');
    expect((await processarEmail(pedido({ tarefa: 'retorno_cliente', contatoId: 'x' }), deps(svc, fetchFalso))).status).toBe(400);
  });

  it('parabens_cliente: lê o envio e manda em nome da clínica', async () => {
    const fetchFalso = vi.fn(async () => new Response('{"id":"em_9"}', { status: 200 }));
    const ENVIO = '23232323-4545-4676-8989-010101010101';
    const { svc } = banco({
      aniversarios_envios: [{ id: ENVIO, clinica_id: CLINICA, cliente_id: 'cli-1', canal: 'app', cupom_id: null }],
      clinica_clientes: [{ clinica_id: CLINICA, cliente_id: 'cli-1', recebe_retorno: true, retorno_token: 'tok-1' }],
    });
    const r = await processarEmail(pedido({ tarefa: 'parabens_cliente', envioId: ENVIO }), deps(svc, fetchFalso));
    expect(await r.json()).toEqual({ ok: true, enviados: 1, pulados: 0, falhas: 0 });
    const corpo = JSON.parse(String((fetchFalso.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.from).toBe('"Espaço Bella via Lembrê" <naoresponda@lembre.app.br>');
    expect(corpo.subject).toBe('Feliz aniversário, Carla!');
    expect((await processarEmail(pedido({ tarefa: 'parabens_cliente', envioId: 'x' }), deps(svc, fetchFalso))).status).toBe(400);
  });

  it('orientacoes_cliente: lê o envio e manda em nome da clínica', async () => {
    const fetchFalso = vi.fn(async () => new Response('{"id":"em_10"}', { status: 200 }));
    const ORI = '56565656-7878-4909-8a1a-2b2b2b2b2b2b';
    const { svc } = banco({
      orientacoes_enviadas: [
        { id: ORI, clinica_id: CLINICA, cliente_id: 'cli-1', clinica_nome: 'Espaço Bella', titulo: 'Cuidados' },
      ],
    });
    const r = await processarEmail(pedido({ tarefa: 'orientacoes_cliente', orientacaoId: ORI }), deps(svc, fetchFalso));
    expect(await r.json()).toEqual({ ok: true, enviados: 1, pulados: 0, falhas: 0 });
    const corpo = JSON.parse(String((fetchFalso.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.from).toBe('"Espaço Bella via Lembrê" <naoresponda@lembre.app.br>');
    expect(corpo.subject).toBe('Cuidados depois do seu atendimento: Espaço Bella');
    expect((await processarEmail(pedido({ tarefa: 'orientacoes_cliente', orientacaoId: 'x' }), deps(svc, fetchFalso))).status).toBe(400);
  });

  it('avaliacao_lembrete: lê o convite e manda em nome da clínica', async () => {
    const fetchFalso = vi.fn(async () => new Response('{"id":"em_11"}', { status: 200 }));
    const { svc } = banco({
      avaliacoes_convites: [
        { agendamento_id: AG, clinica_id: CLINICA, cliente_id: 'cli-1', lembrete_em: '2026-12-23T12:10:00+00:00', lembrete_email: true },
      ],
      agendamentos: [
        { id: AG, clinica_id: CLINICA, cliente_id: 'cli-1', profissional_id: 'prof-1', servico_id: 'srv-1',
          data_hora: '2026-12-21T01:30:00+00:00', status: 'concluido' },
      ],
      avaliacoes: [],
    });
    const r = await processarEmail(pedido({ tarefa: 'avaliacao_lembrete', agendamentoId: AG }), deps(svc, fetchFalso));
    expect(await r.json()).toEqual({ ok: true, enviados: 1, pulados: 0, falhas: 0 });
    const corpo = JSON.parse(String((fetchFalso.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.from).toBe('"Espaço Bella via Lembrê" <naoresponda@lembre.app.br>');
    expect(corpo.subject).toBe('Como foi seu atendimento em Espaço Bella?');
    expect((await processarEmail(pedido({ tarefa: 'avaliacao_lembrete', agendamentoId: 'x' }), deps(svc, fetchFalso))).status).toBe(400);
  });

  it('orcamento_enviado: lê o orçamento e envia em nome da clínica', async () => {
    const fetchFalso = vi.fn(async () => new Response('{"id":"em_7"}', { status: 200 }));
    const ORC = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const { svc } = banco({
      orcamentos: [
        {
          id: ORC, clinica_id: CLINICA, cliente_id: 'cli-1', profissional_id: null, status: 'enviado',
          total: 250, validade: '2026-12-31', sinal_percentual: null, token: 'tok-2', ultimo_envio_em: '2026-12-16T13:00:00+00:00',
        },
      ],
    });
    const r = await processarEmail(pedido({ tarefa: 'orcamento_enviado', orcamentoId: ORC }), deps(svc, fetchFalso));
    expect(await r.json()).toEqual({ ok: true, enviados: 1, pulados: 0, falhas: 0 });
    const corpo = JSON.parse(String((fetchFalso.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.from).toBe('"Espaço Bella via Lembrê" <naoresponda@lembre.app.br>');
    expect(corpo.subject).toBe('Orçamento de Espaço Bella');
    expect(corpo.text).toContain('https://lembre.app.br/orcamento/tok-2');
    expect((await processarEmail(pedido({ tarefa: 'orcamento_enviado', orcamentoId: 'x' }), deps(svc, fetchFalso))).status).toBe(400);
  });

  it('orcamento_vencendo: lê o orçamento e envia o lembrete em nome da clínica', async () => {
    const fetchFalso = vi.fn(async () => new Response('{"id":"em_8"}', { status: 200 }));
    const ORC = 'aaaaaaaa-bbbb-4ccc-8ddd-ffffffffffff';
    const { svc } = banco({
      orcamentos: [
        {
          id: ORC, clinica_id: CLINICA, cliente_id: 'cli-1', status: 'enviado', total: 250, validade: '2026-12-31',
          sinal_percentual: null, token: 'tok-3', lembrete_enviado_em: '2026-12-29T12:05:00+00:00',
        },
      ],
    });
    const r = await processarEmail(pedido({ tarefa: 'orcamento_vencendo', orcamentoId: ORC }), deps(svc, fetchFalso));
    expect(await r.json()).toEqual({ ok: true, enviados: 1, pulados: 0, falhas: 0 });
    const corpo = JSON.parse(String((fetchFalso.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(corpo.from).toBe('"Espaço Bella via Lembrê" <naoresponda@lembre.app.br>');
    expect(corpo.subject).toBe('Seu orçamento de Espaço Bella vale até 31/12/2026');
    expect(corpo.text).toContain('https://lembre.app.br/orcamento/tok-3');
    expect((await processarEmail(pedido({ tarefa: 'orcamento_vencendo', orcamentoId: 'x' }), deps(svc, fetchFalso))).status).toBe(400);
  });

  it('tarefa desconhecida ou id inválido: 400', async () => {
    const fetchFalso = vi.fn();
    const { svc } = banco();
    expect((await processarEmail(pedido({ tarefa: 'spam' }), deps(svc, fetchFalso))).status).toBe(400);
    expect(
      (await processarEmail(pedido({ tarefa: 'agendamento_confirmado', agendamentoId: 'x' }), deps(svc, fetchFalso))).status,
    ).toBe(400);
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('trial_acabando: um envio que falha não para os outros', async () => {
    const fetchFalso = vi
      .fn()
      .mockResolvedValueOnce(new Response('erro', { status: 500 }))
      .mockResolvedValueOnce(new Response('{"id":"em_2"}', { status: 200 }));
    const { svc } = banco({
      assinaturas_clinicas: [
        { clinica_id: CLINICA, status: 'trial', trial_ate: '2026-12-11T12:00:00+00:00', gateway_subscription_id: null },
        { clinica_id: CLINICA, status: 'trial', trial_ate: '2026-12-09T12:00:00+00:00', gateway_subscription_id: null },
      ],
    });
    const r = await processarEmail(pedido({ tarefa: 'trial_acabando' }), deps(svc, fetchFalso));
    expect(await r.json()).toEqual({ ok: true, enviados: 1, pulados: 0, falhas: 1 });
  });
});

describe('disparos ligados nas funções e no banco', () => {
  it('cadastro de clínica: as boas-vindas levam o link de confirmar o e-mail, com a senha que o dono escolheu', () => {
    const fn = ler('supabase/functions/cadastrar-clinica/handler.ts');
    const depoisDoCadastro = fn.slice(fn.indexOf("svc.rpc('register_clinic_owner'"));
    expect(depoisDoCadastro).toMatch(/gerarLinkAuth\(svc, \{ tipo: 'signup', email, senha, destino: linkApp\('\/admin\/boas-vindas'\) \}\)/);
    expect(depoisDoCadastro).toMatch(/linkAcesso: linkConfirmar \?\? linkApp\('\/login'\)/);
    // Sem sessão depois do cadastro: o aceite da privacidade e o endereço ficam no servidor.
    expect(depoisDoCadastro).toMatch(/documento: 'privacidade_termos'/);
    expect(depoisDoCadastro).toMatch(/from\('configuracoes_clinica'\)/);
  });

  it('migration: o lembrete do orçamento sai pelo cron das 09:05 e marca o orçamento antes do e-mail', () => {
    const mig = ler('supabase/migrations/20270103000000_orcamento_lembrete.sql');
    const fn = mig.slice(mig.indexOf('CREATE OR REPLACE FUNCTION public.fn_lembrar_orcamentos'));
    expect(fn.indexOf('SET lembrete_enviado_em = now()')).toBeGreaterThan(0);
    expect(fn.indexOf('SET lembrete_enviado_em = now()')).toBeLessThan(fn.indexOf("'tarefa', 'orcamento_vencendo'"));
    expect(mig).toMatch(/REVOKE ALL ON FUNCTION public\.fn_lembrar_orcamentos\(\) FROM PUBLIC, anon, authenticated/);
    expect(mig).toMatch(/cron\.schedule\('lembrar_orcamentos', '5 12 \* \* \*'/);
    expect(ler('supabase/database/estrutura_completa.sql')).toContain('-- >>> 20270103000000_orcamento_lembrete.sql');
  });

  it('send-email gera o link de criar senha com o Auth', () => {
    const fn = ler('supabase/functions/send-email/index.ts');
    expect(fn).toMatch(/linkSenha: \(email\) => gerarLinkAuth\(svc, \{ tipo: 'recovery', email, destino: linkApp\('\/redefinir-senha\?convite=1'\) \}\)/);
  });

  it('migration: conta criada no banco nasce sem confirmação; o convite sai para a equipe; boas-vindas do Lembrê só para quem se cadastrou', () => {
    const mig = ler('supabase/migrations/20261218000000_convite_por_email.sql');
    const criar = mig.slice(mig.indexOf('CREATE OR REPLACE FUNCTION public.fn_criar_usuario_auth'));
    expect(criar).toMatch(/NULL, NULL,\s+jsonb_build_object\('provider', 'email', 'providers', array\['email'\], 'origem', 'servidor'\)/);
    const registrar = mig.slice(mig.indexOf('CREATE OR REPLACE FUNCTION public.register_user_as_admin'));
    expect(registrar).toMatch(/'tarefa',\s+'convite_equipe'/);
    const conta = mig.slice(mig.indexOf('CREATE OR REPLACE FUNCTION public.fn_email_boas_vindas_conta'));
    expect(conta).toMatch(/COALESCE\(NEW\.raw_app_meta_data->>'origem', ''\) <> 'servidor'/);
    expect(ler('supabase/database/estrutura_completa.sql')).toContain('-- >>> 20261218000000_convite_por_email.sql');
  });

  it('cadastro de clínica manda as boas-vindas depois de criar a conta', () => {
    const fn = ler('supabase/functions/cadastrar-clinica/handler.ts');
    const depoisDoCadastro = fn.slice(fn.indexOf("svc.rpc('register_clinic_owner'"));
    expect(depoisDoCadastro).toMatch(/avisarPorEmail\(\{[\s\S]*modelo: 'boas_vindas'[\s\S]*chave: `boas-vindas:\$\{data\?\.clinica_id\}`/);
  });

  it('webhook da plataforma: fatura nova (fora do cartão já salvo) e inadimplência', () => {
    const fn = ler('supabase/functions/asaas-platform-webhook/handler.ts');
    // Cartão sem cartão salvo também recebe o e-mail: a clínica paga na fatura (item 2.14).
    expect(fn).toMatch(/!faturaAnterior && !parcelaSeguinte && st === 'PENDING' && avisarFaturaNova\(p\.billingType, ass\?\.card_last4\)/);
    expect(fn).toMatch(/avisarAdmins\(svc, clinicaId, 'fatura_assinatura', `fatura:\$\{p\.id\}`/);
    const vencido = fn.slice(fn.indexOf('} else if (isOverdue) {'), fn.indexOf('} else if (isRefund) {'));
    expect(vencido).toMatch(/avisarAdmins\(svc, clinicaId, 'inadimplencia', `inadimplencia:\$\{p\.id\}`/);
  });

  it('webhook da clínica liga o envio do recibo', () => {
    expect(ler('supabase/functions/asaas-webhook/index.ts')).toMatch(/avisar: avisarPorEmail/);
  });

  it('migration: trigger da confirmação e cron do fim do teste, espelhados na estrutura', () => {
    const mig = ler('supabase/migrations/20261208000000_email_transacional.sql');
    expect(mig).toMatch(/AFTER INSERT OR UPDATE OF status, data_hora ON public\.agendamentos/);
    expect(mig).toMatch(/NEW\.status = 'confirmado'\s+AND NEW\.data_hora > now\(\)/);
    expect(mig).toMatch(/EXCEPTION WHEN OTHERS THEN/);
    expect(mig).toMatch(/REVOKE ALL ON FUNCTION public\.fn_email_agendamento_confirmado\(\) FROM PUBLIC, anon, authenticated/);
    expect(mig).toMatch(/cron\.schedule\('email_trial_acabando', '0 12 \* \* \*'/);
    const est = ler('supabase/database/estrutura_completa.sql');
    expect(est).toContain('-- >>> 20261208000000_email_transacional.sql');
    expect(est).toContain('trg_email_agendamento_confirmado');
    expect(est).toContain('trg_email_boas_vindas_cliente');
  });

  it('migration do reagendamento: e-mail próprio na troca de horário, e a confirmação não repete', () => {
    const mig = ler('supabase/migrations/20270105000000_email_reagendamento.sql');
    const conf = mig.slice(mig.indexOf('CREATE OR REPLACE FUNCTION public.fn_email_agendamento_confirmado'));
    // Confirmação quando o status vira confirmado sem troca de horário (com troca,
    // sai o e-mail do reagendamento, e só ele).
    expect(conf).toMatch(
      /NEW\.status = 'confirmado'\s+AND NEW\.data_hora > now\(\)\s+AND \(TG_OP = 'INSERT'\s+OR \(OLD\.status IS DISTINCT FROM 'confirmado'\s+AND OLD\.data_hora IS NOT DISTINCT FROM NEW\.data_hora\)\)/,
    );
    const reag = mig.slice(mig.indexOf('CREATE OR REPLACE FUNCTION public.fn_email_agendamento_reagendado'));
    expect(reag).toMatch(/OLD\.data_hora IS DISTINCT FROM NEW\.data_hora/);
    expect(reag).toMatch(/NEW\.status IN \('reservado', 'pendente', 'confirmado'\)/);
    expect(reag).toMatch(/NEW\.data_hora > now\(\)/);
    expect(reag).toMatch(/'tarefa',\s+'agendamento_reagendado'/);
    expect(reag).toMatch(/'anteriorEm',\s+OLD\.data_hora/);
    expect(reag).toMatch(/EXCEPTION WHEN OTHERS THEN/);
    expect(mig).toMatch(/AFTER UPDATE OF data_hora ON public\.agendamentos/);
    expect(mig).toMatch(/REVOKE ALL ON FUNCTION public\.fn_email_agendamento_reagendado\(\) FROM PUBLIC, anon, authenticated/);
    const est = ler('supabase/database/estrutura_completa.sql');
    expect(est).toContain('-- >>> 20270105000000_email_reagendamento.sql');
    expect(est).toContain('trg_email_agendamento_reagendado');
  });

  it('migration: boas-vindas ao Lembrê só na conta que a cliente criou pelo app, já confirmada', () => {
    const mig = ler('supabase/migrations/20261208000000_email_transacional.sql');
    expect(mig).toMatch(/AFTER INSERT OR UPDATE OF email_confirmed_at ON auth\.users/);
    const fn = mig.slice(mig.indexOf('CREATE OR REPLACE FUNCTION public.fn_email_boas_vindas_conta'));
    // Contas da clínica, do cadastro de clínica e da importação são criadas no
    // banco (fn_criar_usuario_auth), não pelo servidor de Auth.
    expect(fn).toMatch(/session_user = 'supabase_auth_admin'/);
    expect(fn).toMatch(/NEW\.email_confirmed_at IS NOT NULL\s+AND \(TG_OP = 'INSERT' OR OLD\.email_confirmed_at IS NULL\)/);
    expect(fn).toMatch(/'tarefa',\s+'boas_vindas_conta'/);
    expect(mig).toMatch(/REVOKE ALL ON FUNCTION public\.fn_email_boas_vindas_conta\(\) FROM PUBLIC, anon, authenticated/);
    expect(ler('supabase/database/estrutura_completa.sql')).toContain('trg_email_boas_vindas_conta');
  });

  it('migration: boas-vindas da clínica só quando ela cadastrou ou o pedido foi aceito, e nunca na importação', () => {
    const mig = ler('supabase/migrations/20261208000000_email_transacional.sql');
    expect(mig).toMatch(
      /AFTER INSERT ON public\.clinica_clientes\s+FOR EACH ROW\s+WHEN \(NEW\.origem IN \('cadastro_clinica', 'convite'\)\)/,
    );
    expect(mig).toMatch(/current_setting\('lembre\.importando_clientes', true\), ''\) <> 'on'/);
    // A importação liga o sinal antes de cadastrar a primeira cliente.
    const importar = mig.slice(mig.indexOf('CREATE OR REPLACE FUNCTION public.importar_clientes'));
    expect(importar.indexOf("set_config('lembre.importando_clientes', 'on', true)")).toBeGreaterThan(0);
    expect(importar.indexOf("set_config('lembre.importando_clientes'")).toBeLessThan(
      importar.indexOf('public.cadastrar_cliente_clinica('),
    );
  });
});
