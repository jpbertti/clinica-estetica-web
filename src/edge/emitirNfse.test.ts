// Fase 5, item 5.2: Edge Function emitir-nfse (NFS-e pelo Asaas).
// Roda o handler com Supabase e Asaas falsos: só a equipe da clínica emite,
// só o admin cancela, o cliente precisa de CPF, a nota vai ligada à cobrança
// do Asaas quando o pagamento foi online e o status do Asaas vira o da nota.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { processarNfse, type DepsNfse } from '../../supabase/functions/emitir-nfse/handler.ts';
import { estadoDaNota, dataFiscal } from '../../supabase/functions/_shared/nfse.ts';
import { supabaseFalso } from '@/test/supabaseFalso';

const CLINICA = '11111111-2222-4333-8444-555555555555';
const NOTA = '22222222-3333-4444-8555-666666666666';
const AG = '33333333-4444-4555-8666-777777777777';
const PROF = { id: 'prof-1' };
const ADMIN = { id: 'admin-1' };
const AGORA = new Date('2026-12-06T01:30:00Z'); // 05/12 22h30 em São Paulo

type Cenario = {
  usuario?: { id: string } | null;
  nota?: Record<string, unknown> | null;
  config?: Record<string, unknown> | null;
  segredos?: Record<string, unknown> | null;
  cliente?: Record<string, unknown>;
  ag?: Record<string, unknown>;
  tx?: Record<string, unknown> | null;
  permissoes?: Record<string, boolean>;
};

let asaas: {
  criarNota: ReturnType<typeof vi.fn>;
  emitirAgora: ReturnType<typeof vi.fn>;
  consultarNota: ReturnType<typeof vi.fn>;
  cancelarNota: ReturnType<typeof vi.fn>;
  findOrCreateCustomer: ReturnType<typeof vi.fn>;
};

beforeEach(() => {
  asaas = {
    criarNota: vi.fn(async () => ({ id: 'inv_1', status: 'SCHEDULED' })),
    emitirAgora: vi.fn(async () => ({ id: 'inv_1', status: 'SYNCHRONIZED' })),
    consultarNota: vi.fn(async () => ({
      id: 'inv_1',
      status: 'AUTHORIZED',
      number: '1234',
      validationCode: 'ABC-9',
      pdfUrl: 'https://asaas.test/nota.pdf',
      xmlUrl: 'https://asaas.test/nota.xml',
    })),
    cancelarNota: vi.fn(async () => ({ id: 'inv_1', status: 'CANCELED' })),
    findOrCreateCustomer: vi.fn(async () => 'cus_1'),
  };
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

function montar(c: Cenario = {}) {
  const banco = supabaseFalso(
    {
      nfse_notas:
        c.nota === null
          ? []
          : [
              {
                id: NOTA,
                clinica_id: CLINICA,
                agendamento_id: AG,
                cliente_id: 'cli-1',
                descricao: 'Limpeza de pele',
                valor: 150,
                status: 'pendente',
                externo_id: null,
                ...(c.nota ?? {}),
              },
            ],
      profissional_clinicas: [
        { profissional_id: PROF.id, clinica_id: CLINICA, papel: 'profissional', ativo: true, permissoes: { financeiro: true, ...(c.permissoes ?? {}) } },
        { profissional_id: ADMIN.id, clinica_id: CLINICA, papel: 'admin', ativo: true },
      ],
      perfis: [
        { id: PROF.id, ativo: true },
        { id: ADMIN.id, ativo: true },
        {
          id: 'cli-1',
          ativo: true,
          nome_completo: 'Maria Souza',
          email: 'maria@cliente.test',
          telefone: '11999998888',
          cpf: '529.982.247-25',
          ...(c.cliente ?? {}),
        },
      ],
      nfse_config:
        c.config === null
          ? []
          : [
              {
                clinica_id: CLINICA,
                ativo: true,
                provedor: 'asaas',
                codigo_servico: '06.02',
                servico_municipal_id: null,
                servico_municipal_nome: 'Estética',
                aliquota_iss: 2,
                reter_iss: false,
                descricao_padrao: 'Serviço de estética',
                ...(c.config ?? {}),
              },
            ],
      agendamentos: [{ id: AG, clinica_id: CLINICA, cliente_id: 'cli-1', pago: true, ...(c.ag ?? {}) }],
      pagamentos_transacoes:
        c.tx === null || c.tx === undefined
          ? []
          : [{ agendamento_id: AG, provedor: 'asaas', status: 'confirmado', gateway_payment_id: 'pay_9', ...c.tx }],
    },
    {
      rpc: {
        pagamento_segredos: () => ({
          data:
            c.segredos === null
              ? null
              : { ativo: true, provedor: 'asaas', chave_api: 'chave', ambiente: 'producao', ...(c.segredos ?? {}) },
          error: null,
        }),
      },
    },
  );
  const deps: DepsNfse = {
    usuario: async () => (c.usuario === undefined ? PROF : c.usuario),
    svc: banco.svc as unknown as DepsNfse['svc'],
    asaas: asaas as unknown as DepsNfse['asaas'],
    agora: () => AGORA,
  };
  return { banco, deps };
}

function pedido(body: unknown, metodo = 'POST'): Request {
  return new Request('https://fn.local/emitir-nfse', {
    method: metodo,
    headers: { 'Content-Type': 'application/json' },
    body: metodo === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
}

async function chamar(body: unknown, c: Cenario = {}) {
  const { banco, deps } = montar(c);
  const res = await processarNfse(pedido(body), deps);
  return { res, corpo: await res.json(), banco, nota: banco.tabelas.nfse_notas[0] };
}

describe('emitir-nfse: quem pode', () => {
  it('OPTIONS responde ao preflight e GET é recusado', async () => {
    const { deps } = montar();
    expect((await processarNfse(new Request('https://fn.local', { method: 'OPTIONS' }), deps)).status).toBe(200);
    expect((await processarNfse(new Request('https://fn.local', { method: 'GET' }), deps)).status).toBe(405);
  });

  it('sem login: unauthorized, sem tocar no Asaas', async () => {
    const { corpo } = await chamar({ notaId: NOTA, acao: 'emitir' }, { usuario: null });
    expect(corpo).toMatchObject({ ok: false, code: 'unauthorized' });
    expect(asaas.criarNota).not.toHaveBeenCalled();
  });

  it('pedido quebrado ou ação desconhecida é recusado', async () => {
    expect((await chamar('{x')).corpo.code).toBe('invalid_json');
    expect((await chamar({ notaId: 'nao-uuid', acao: 'emitir' })).corpo.code).toBe('invalid_input');
    expect((await chamar({ notaId: NOTA, acao: 'apagar' })).corpo.code).toBe('invalid_input');
  });

  it('nota que não existe', async () => {
    expect((await chamar({ notaId: NOTA, acao: 'emitir' }, { nota: null })).corpo.code).toBe('nota_nao_encontrada');
  });

  it('quem não é da clínica: forbidden', async () => {
    const { corpo } = await chamar({ notaId: NOTA, acao: 'emitir' }, { usuario: { id: 'de-fora' } });
    expect(corpo.code).toBe('forbidden');
    expect(asaas.criarNota).not.toHaveBeenCalled();
  });

  it('sem a permissão financeiro não emite; o admin sempre emite', async () => {
    const sem = await chamar({ notaId: NOTA, acao: 'emitir' }, { permissoes: { financeiro: false } });
    expect(sem.corpo.code).toBe('forbidden');
    expect(asaas.criarNota).not.toHaveBeenCalled();
    const admin = await chamar({ notaId: NOTA, acao: 'emitir' }, { usuario: ADMIN, permissoes: { financeiro: false } });
    expect(admin.corpo.ok).toBe(true);
  });

  it('só o admin cancela', async () => {
    const { corpo } = await chamar(
      { notaId: NOTA, acao: 'cancelar' },
      { nota: { status: 'emitida', externo_id: 'inv_1' } },
    );
    expect(corpo.code).toBe('forbidden');
    expect(asaas.cancelarNota).not.toHaveBeenCalled();
  });
});

describe('emitir-nfse: antes de chamar o Asaas', () => {
  it('NFS-e desligada ou com outro provedor', async () => {
    expect((await chamar({ notaId: NOTA, acao: 'emitir' }, { config: null })).corpo.code).toBe('nfse_nao_configurada');
    expect((await chamar({ notaId: NOTA, acao: 'emitir' }, { config: { ativo: false } })).corpo.code).toBe(
      'nfse_nao_configurada',
    );
    expect((await chamar({ notaId: NOTA, acao: 'emitir' }, { config: { provedor: 'manual' } })).corpo.code).toBe(
      'nfse_nao_configurada',
    );
  });

  it('sem código de serviço: pede para configurar', async () => {
    const { corpo } = await chamar(
      { notaId: NOTA, acao: 'emitir' },
      { config: { codigo_servico: '', servico_municipal_id: null } },
    );
    expect(corpo.code).toBe('nfse_nao_configurada');
  });

  it('sem chave do Asaas: gateway_not_configured', async () => {
    const { corpo } = await chamar({ notaId: NOTA, acao: 'emitir' }, { segredos: { chave_api: null } });
    expect(corpo.code).toBe('gateway_not_configured');
  });

  it('cliente sem CPF: avisa e a nota continua pendente', async () => {
    const { corpo, nota } = await chamar({ notaId: NOTA, acao: 'emitir' }, { cliente: { cpf: null } });
    expect(corpo).toMatchObject({ ok: false, code: 'cliente_sem_cpf' });
    expect(corpo.message).toMatch(/CPF/);
    expect(nota.status).toBe('pendente');
    expect(asaas.criarNota).not.toHaveBeenCalled();
  });

  it('atendimento não pago: recusa', async () => {
    const { corpo } = await chamar({ notaId: NOTA, acao: 'emitir' }, { ag: { pago: false } });
    expect(corpo.code).toBe('nao_pago');
    expect(asaas.criarNota).not.toHaveBeenCalled();
  });

  it('nota já emitida: não cria outra no Asaas', async () => {
    const { corpo } = await chamar(
      { notaId: NOTA, acao: 'emitir' },
      { nota: { status: 'emitida', externo_id: 'inv_1' } },
    );
    expect(corpo.ok).toBe(true);
    expect(asaas.criarNota).not.toHaveBeenCalled();
  });
});

describe('emitir-nfse: emissão', () => {
  it('pagamento online: a nota vai ligada à cobrança do Asaas', async () => {
    const { corpo, nota } = await chamar({ notaId: NOTA, acao: 'emitir' }, { tx: {} });
    expect(corpo.ok).toBe(true);
    const [amb, chave, dados] = asaas.criarNota.mock.calls[0];
    expect(amb).toBe('producao');
    expect(chave).toBe('chave');
    expect(dados).toMatchObject({
      payment: 'pay_9',
      serviceDescription: 'Limpeza de pele',
      value: 150,
      deductions: 0,
      effectiveDate: '2026-12-05',
      municipalServiceCode: '06.02',
      municipalServiceName: 'Estética',
      externalReference: NOTA,
      taxes: { retainIss: false, iss: 2, cofins: 0, csll: 0, inss: 0, ir: 0, pis: 0 },
    });
    expect(dados.customer).toBeUndefined();
    expect(asaas.findOrCreateCustomer).not.toHaveBeenCalled();
    expect(nota.externo_id).toBe('inv_1');
  });

  it('pagamento no balcão: usa o cliente do Asaas com CPF só com números', async () => {
    await chamar({ notaId: NOTA, acao: 'emitir' });
    expect(asaas.findOrCreateCustomer.mock.calls[0][2]).toMatchObject({
      name: 'Maria Souza',
      cpfCnpj: '52998224725',
      email: 'maria@cliente.test',
      externalReference: 'cli-1',
    });
    expect(asaas.criarNota.mock.calls[0][2]).toMatchObject({ customer: 'cus_1' });
    expect(asaas.criarNota.mock.calls[0][2].payment).toBeUndefined();
  });

  it('serviço pelo id do Asaas quando a clínica informou', async () => {
    await chamar({ notaId: NOTA, acao: 'emitir' }, { config: { servico_municipal_id: '987' } });
    const dados = asaas.criarNota.mock.calls[0][2];
    expect(dados.municipalServiceId).toBe('987');
    expect(dados.municipalServiceCode).toBeUndefined();
  });

  it('sem descrição na nota: usa a padrão da clínica', async () => {
    await chamar({ notaId: NOTA, acao: 'emitir' }, { nota: { descricao: '' } });
    expect(asaas.criarNota.mock.calls[0][2].serviceDescription).toBe('Serviço de estética');
  });

  it('pede a emissão na hora e a nota fica em processamento', async () => {
    const { corpo, nota } = await chamar({ notaId: NOTA, acao: 'emitir' });
    expect(asaas.emitirAgora).toHaveBeenCalledWith('producao', 'chave', 'inv_1');
    expect(nota.status).toBe('processando');
    expect(corpo.nota.status).toBe('processando');
  });

  it('emitir na hora falhou: continua agendada, sem erro', async () => {
    asaas.emitirAgora.mockRejectedValueOnce(new Error('ainda não'));
    const { corpo, nota } = await chamar({ notaId: NOTA, acao: 'emitir' });
    expect(corpo.ok).toBe(true);
    expect(nota.status).toBe('processando');
  });

  it('Asaas recusou: nota em erro com o motivo, sem o detalhe técnico', async () => {
    asaas.criarNota.mockRejectedValueOnce(
      new Error('Informe a inscrição municipal. [POST /invoices → 400]'),
    );
    const { corpo, nota } = await chamar({ notaId: NOTA, acao: 'emitir' });
    expect(corpo).toMatchObject({ ok: false, code: 'asaas_erro', message: 'Informe a inscrição municipal.' });
    expect(nota.status).toBe('erro');
    expect(nota.mensagem).toBe('Informe a inscrição municipal.');
  });

  it('nota com erro pode ser emitida de novo', async () => {
    const { corpo } = await chamar(
      { notaId: NOTA, acao: 'emitir' },
      { nota: { status: 'erro', externo_id: 'inv_velho', mensagem: 'falhou' } },
    );
    expect(corpo.ok).toBe(true);
    expect(asaas.criarNota).toHaveBeenCalledTimes(1);
  });

  it('nota cancelada não volta', async () => {
    const { corpo } = await chamar({ notaId: NOTA, acao: 'emitir' }, { nota: { status: 'cancelada' } });
    expect(corpo.code).toBe('nota_cancelada');
  });
});

describe('emitir-nfse: consultar e cancelar', () => {
  it('consultar traz número, PDF e XML', async () => {
    const { corpo, nota } = await chamar(
      { notaId: NOTA, acao: 'consultar' },
      { nota: { status: 'processando', externo_id: 'inv_1' } },
    );
    expect(asaas.consultarNota).toHaveBeenCalledWith('producao', 'chave', 'inv_1');
    expect(nota).toMatchObject({
      status: 'emitida',
      numero: '1234',
      codigo_verificacao: 'ABC-9',
      url_pdf: 'https://asaas.test/nota.pdf',
      url_xml: 'https://asaas.test/nota.xml',
    });
    expect(corpo.nota.status).toBe('emitida');
  });

  it('consultar nota que nunca foi ao Asaas devolve como está', async () => {
    const { corpo } = await chamar({ notaId: NOTA, acao: 'consultar' });
    expect(corpo).toMatchObject({ ok: true, nota: { status: 'pendente' } });
    expect(asaas.consultarNota).not.toHaveBeenCalled();
  });

  it('admin cancela a nota emitida', async () => {
    const { nota } = await chamar(
      { notaId: NOTA, acao: 'cancelar' },
      { usuario: ADMIN, nota: { status: 'emitida', externo_id: 'inv_1' } },
    );
    expect(asaas.cancelarNota).toHaveBeenCalledWith('producao', 'chave', 'inv_1');
    expect(nota.status).toBe('cancelada');
  });

  it('cancelar nota que nunca foi ao Asaas só marca cancelada', async () => {
    const { nota } = await chamar({ notaId: NOTA, acao: 'cancelar' }, { usuario: ADMIN });
    expect(asaas.cancelarNota).not.toHaveBeenCalled();
    expect(nota.status).toBe('cancelada');
  });
});

describe('estadoDaNota e dataFiscal', () => {
  it('status do Asaas viram os da nota', () => {
    expect(estadoDaNota({ id: 'i', status: 'SCHEDULED' }).status).toBe('processando');
    expect(estadoDaNota({ id: 'i', status: 'SYNCHRONIZED' }).status).toBe('processando');
    expect(estadoDaNota({ id: 'i', status: 'AUTHORIZED' }).status).toBe('emitida');
    expect(estadoDaNota({ id: 'i', status: 'CANCELED' }).status).toBe('cancelada');
    expect(estadoDaNota({ id: 'i', status: 'ERROR', statusDescription: 'CNAE inválido' })).toMatchObject({
      status: 'erro',
      mensagem: 'CNAE inválido',
    });
    expect(estadoDaNota({ id: 'i', status: 'PROCESSING_CANCELLATION' })).toMatchObject({ status: 'emitida' });
    expect(estadoDaNota({ id: 'i', status: 'CANCELLATION_DENIED', statusDescription: 'Prazo vencido' })).toMatchObject({
      status: 'emitida',
      mensagem: 'Prazo vencido',
    });
  });

  it('erro sem descrição ganha uma mensagem', () => {
    expect(estadoDaNota({ id: 'i', status: 'ERROR' }).mensagem).toBeTruthy();
  });

  it('data da nota é o dia em São Paulo', () => {
    expect(dataFiscal(new Date('2026-12-06T01:30:00Z'))).toBe('2026-12-05');
    expect(dataFiscal(new Date('2026-12-06T03:30:00Z'))).toBe('2026-12-06');
  });
});
