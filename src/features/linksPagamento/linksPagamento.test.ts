// Regras puras do link de pagamento (14.3): situação pela data, abas,
// validação do formulário, itens para o banco, texto do WhatsApp, leitura do
// link público e erros da pagar-cobranca.
import { describe, expect, it } from 'vitest';
import {
  abaDoLink,
  acoesDoLink,
  chaveErroPagar,
  documentoValido,
  itensParaSalvar,
  lerLinkPublico,
  linkCobranca,
  linkPagavel,
  mensagemLink,
  opcoesParcelas,
  statusEfetivo,
  totalDoRascunho,
  validarLink,
  type ItemRascunhoLink,
  type RascunhoLink,
} from './linksPagamento';

const HOJE = '2026-12-20';
const livre = (p: Partial<ItemRascunhoLink> = {}): ItemRascunhoLink => ({
  chave: 'a',
  tipo: 'livre',
  refId: null,
  nome: 'Taxa',
  quantidade: 1,
  valorUnitario: 50,
  ...p,
});
const base = (p: Partial<RascunhoLink> = {}): RascunhoLink => ({
  clienteId: null,
  nome: 'Maria Teste',
  telefone: '11988887777',
  itens: [livre()],
  aceitaPix: true,
  aceitaCartao: false,
  validade: '2026-12-27',
  observacoes: '',
  ...p,
});

describe('situação e abas', () => {
  it('aberta com a validade passada já é vencida; no dia ainda vale', () => {
    expect(statusEfetivo('aberta', '2026-12-19', HOJE)).toBe('vencida');
    expect(statusEfetivo('aberta', HOJE, HOJE)).toBe('aberta');
    expect(statusEfetivo('paga', '2026-12-01', HOJE)).toBe('paga');
  });

  it('cada situação vai para uma aba', () => {
    expect(abaDoLink('aberta')).toBe('abertos');
    expect(abaDoLink('paga')).toBe('pagos');
    expect(abaDoLink('vencida')).toBe('encerrados');
    expect(abaDoLink('cancelada')).toBe('encerrados');
    expect(abaDoLink('estornada')).toBe('encerrados');
  });

  it('vencido não envia mas cancela (para limpar a cobrança no Asaas); pago não faz nada', () => {
    expect(acoesDoLink('aberta')).toEqual({ enviar: true, cancelar: true });
    expect(acoesDoLink('vencida')).toEqual({ enviar: false, cancelar: true });
    expect(acoesDoLink('paga')).toEqual({ enviar: false, cancelar: false });
  });
});

describe('formulário', () => {
  it('rascunho certo passa', () => {
    expect(validarLink(base(), HOJE)).toEqual({});
  });

  it('pessoa avulsa precisa de nome; telefone é opcional, mas com DDD', () => {
    expect(validarLink(base({ nome: 'Al' }), HOJE).quem).toBe('link.erro.quem');
    expect(validarLink(base({ telefone: '' }), HOJE).telefone).toBeUndefined();
    expect(validarLink(base({ telefone: '9999' }), HOJE).telefone).toBe('link.erro.telefone');
    expect(validarLink(base({ clienteId: 'c1', nome: '', telefone: '' }), HOJE)).toEqual({});
  });

  it('itens: pelo menos um, com valor e descrição, somando R$ 5', () => {
    expect(validarLink(base({ itens: [] }), HOJE).itens).toBe('link.erro.semItens');
    expect(validarLink(base({ itens: [livre({ nome: ' ' })] }), HOJE).itens).toBe('link.erro.item');
    expect(validarLink(base({ itens: [livre({ valorUnitario: 0 })] }), HOJE).itens).toBe('link.erro.item');
    expect(validarLink(base({ itens: [livre({ valorUnitario: 4.99 })] }), HOJE).itens).toBe('link.erro.totalMinimo');
    expect(
      validarLink(base({ itens: [livre({ tipo: 'agendamento', refId: 'ag1' })] }), HOJE).itens,
    ).toBe('link.erro.agendamentoSemCliente');
  });

  it('forma, validade (hoje até 30 dias) e mensagem', () => {
    expect(validarLink(base({ aceitaPix: false }), HOJE).formas).toBe('link.erro.formas');
    expect(validarLink(base({ validade: '2026-12-19' }), HOJE).validade).toBe('link.erro.validade');
    expect(validarLink(base({ validade: '2027-01-20' }), HOJE).validade).toBe('link.erro.validade');
    expect(validarLink(base({ validade: '2027-01-19' }), HOJE).validade).toBeUndefined();
    expect(validarLink(base({ observacoes: 'x'.repeat(501) }), HOJE).observacoes).toBe('link.erro.observacoes');
  });

  it('total da prévia em centavos', () => {
    expect(totalDoRascunho([livre({ valorUnitario: 0.1 }), livre({ tipo: 'produto', quantidade: 3, valorUnitario: 0.2 })])).toBe(0.7);
  });

  it('itens no formato do banco: agendamento só o id, produto com quantidade, livre com nome', () => {
    expect(
      itensParaSalvar([
        livre({ tipo: 'agendamento', refId: 'ag1', nome: 'Limpeza', valorUnitario: 120 }),
        livre({ tipo: 'produto', refId: 'pr1', nome: 'Protetor', quantidade: 2, valorUnitario: 80 }),
        livre({ nome: '  Taxa de avaliação ', valorUnitario: 30 }),
      ]),
    ).toEqual([
      { tipo: 'agendamento', id: 'ag1' },
      { tipo: 'produto', id: 'pr1', quantidade: 2, valor_unitario: 80 },
      { tipo: 'livre', nome: 'Taxa de avaliação', valor_unitario: 30 },
    ]);
  });
});

describe('envio', () => {
  it('link e texto do WhatsApp com o primeiro nome', () => {
    const link = linkCobranca('https://app.exemplo.com/', 'tok');
    expect(link).toBe('https://app.exemplo.com/pagar/tok');
    expect(
      mensagemLink('Oi {cliente}, {total} na {clinica} até {validade}: {link}', {
        nome: 'Maria Teste',
        clinica: 'Clínica Exemplo',
        total: 'R$ 50,00',
        validade: '27/12/2026',
        link,
      }),
    ).toBe('Oi Maria, R$ 50,00 na Clínica Exemplo até 27/12/2026: https://app.exemplo.com/pagar/tok');
  });
});

describe('link público', () => {
  it('lê o JSON do banco e esconde o que veio errado', () => {
    const l = lerLinkPublico({
      status: 'aberta',
      clinica: { nome: 'Clínica Exemplo', slug: 'clinica-exemplo', logo: null },
      primeiro_nome: 'Maria',
      validade: '2026-12-27',
      total: '170.00',
      observacoes: null,
      aceita_pix: true,
      aceita_cartao: true,
      parcelas_max: 40,
      pagamento_online: true,
      pago_em: null,
      itens: [{ tipo: 'produto', nome: 'Protetor', quantidade: 2, valor_unitario: 80, valor_total: 160 }, null, { tipo: 'x', nome: 'Taxa', valor_total: 10 }],
    });
    expect(l).toMatchObject({ status: 'aberta', total: 170, parcelasMax: 12, primeiroNome: 'Maria' });
    expect(l?.itens).toEqual([
      { tipo: 'produto', nome: 'Protetor', quantidade: 2, valorUnitario: 80, valorTotal: 160 },
      { tipo: 'livre', nome: 'Taxa', quantidade: 1, valorUnitario: 0, valorTotal: 10 },
    ]);
    expect(l && linkPagavel(l)).toBe(true);
    expect(lerLinkPublico(null)).toBeNull();
  });

  it('não paga sem pagamento online ou fora de aberta', () => {
    const l = lerLinkPublico({ status: 'aberta', pagamento_online: false, aceita_pix: true })!;
    expect(linkPagavel(l)).toBe(false);
    expect(linkPagavel({ ...l, pagamentoOnline: true, status: 'vencida' })).toBe(false);
  });

  it('CPF ou CNPJ só com os dígitos', () => {
    expect(documentoValido('529.982.247-25')).toBe('52998224725');
    expect(documentoValido('12.345.678/0001-90')).toBe('12345678000190');
    expect(documentoValido('123')).toBeNull();
  });

  it('parcelas de 1 a N (até 12)', () => {
    expect(opcoesParcelas(3)).toEqual([1, 2, 3]);
    expect(opcoesParcelas(0)).toEqual([1]);
    expect(opcoesParcelas(20)).toHaveLength(12);
  });

  it('erro conhecido vira texto próprio; o resto, o genérico', () => {
    expect(chaveErroPagar('too_many_attempts')).toBe('pagar.erro.tentativas');
    expect(chaveErroPagar('cpf_required')).toBe('pagar.erro.cpf');
    expect(chaveErroPagar('gateway_error')).toBe('pagar.erro.generico');
    expect(chaveErroPagar(undefined)).toBe('pagar.erro.generico');
  });
});
