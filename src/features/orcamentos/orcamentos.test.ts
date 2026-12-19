// Regras puras do orçamento (11.2): as contas da prévia batem com as do banco,
// as abas, a validação, o texto do WhatsApp e a leitura do link.
import { describe, expect, it } from 'vitest';
import {
  abaDoStatus,
  acoesDoStatus,
  calcularTotais,
  diasParaVencer,
  escolhaNaAprovacao,
  lerOrcamentoPublico,
  linkOrcamento,
  mensagemWhatsApp,
  nomeAceiteValido,
  pagamentoDoItem,
  paraSalvar,
  somarDias,
  tituloItens,
  validarRascunho,
  valorSinal,
  type ItemRascunho,
  type Rascunho,
} from './orcamentos';

const item = (p: Partial<ItemRascunho>): ItemRascunho => ({
  chave: 'k',
  tipo: 'servico',
  refId: 's1',
  nome: 'Peeling',
  quantidade: 1,
  valorUnitario: 100,
  ...p,
});

const HOJE = '2026-12-16';
const rascunho = (p: Partial<Rascunho> = {}): Rascunho => ({
  clienteId: 'cli',
  itens: [item({})],
  descontoTipo: null,
  descontoValor: null,
  validade: somarDias(HOJE, 15),
  sinalPercentual: null,
  observacoes: '',
  notaInterna: '',
  ...p,
});

describe('contas da prévia (as mesmas do salvar_orcamento)', () => {
  // O exemplo do teste do banco: 3 x 100 + 450 + 2 x 50 = 850, 10% = 765.
  const itens = [
    item({ quantidade: 3, valorUnitario: 100 }),
    item({ tipo: 'pacote', quantidade: 1, valorUnitario: 450 }),
    item({ tipo: 'produto', quantidade: 2, valorUnitario: 50 }),
  ];

  it('desconto em %', () => {
    expect(calcularTotais(itens, 'percentual', 10)).toEqual({ subtotal: 850, desconto: 85, total: 765 });
  });

  it('desconto em R$ não passa do subtotal', () => {
    expect(calcularTotais(itens, 'valor', 10)).toEqual({ subtotal: 850, desconto: 10, total: 840 });
    expect(calcularTotais(itens, 'valor', 9000).total).toBe(0);
  });

  it('sem desconto e com centavos', () => {
    expect(calcularTotais([item({ quantidade: 3, valorUnitario: 33.33 })], null, 50)).toEqual({ subtotal: 99.99, desconto: 0, total: 99.99 });
  });

  it('sinal em % do total, arredondado', () => {
    expect(valorSinal(998.1, 30)).toBe(299.43);
    expect(valorSinal(100, null)).toBeNull();
  });
});

describe('abas e ações', () => {
  it('cada situação cai numa aba', () => {
    expect(abaDoStatus('rascunho')).toBe('abertos');
    expect(abaDoStatus('enviado')).toBe('abertos');
    expect(abaDoStatus('aguardando_pagamento')).toBe('abertos');
    expect(abaDoStatus('aprovado')).toBe('aprovados');
    expect(abaDoStatus('recusado')).toBe('recusados');
    expect(abaDoStatus('vencido')).toBe('encerrados');
    expect(abaDoStatus('cancelado')).toBe('encerrados');
  });

  it('rascunho edita e envia; enviado lembra e reenvia; vencido não', () => {
    expect(acoesDoStatus('rascunho', false)).toMatchObject({ editar: true, enviar: true, lembrar: false, copiarLink: false, cancelar: true });
    expect(acoesDoStatus('enviado', false)).toMatchObject({ editar: false, enviar: true, lembrar: true, copiarLink: true, cancelar: true });
    expect(acoesDoStatus('enviado', true)).toMatchObject({ enviar: false, lembrar: false });
    expect(acoesDoStatus('aprovado', false)).toMatchObject({ editar: false, enviar: false, cancelar: false, duplicar: true });
  });
});

describe('datas', () => {
  it('dias para vencer', () => {
    expect(diasParaVencer('2026-12-31', HOJE)).toBe(15);
    expect(diasParaVencer(HOJE, HOJE)).toBe(0);
    expect(diasParaVencer('2026-12-15', HOJE)).toBe(-1);
    expect(somarDias('2026-12-25', 10)).toBe('2027-01-04');
  });
});

describe('validação do formulário', () => {
  it('o padrão passa', () => {
    expect(validarRascunho(rascunho(), HOJE)).toEqual({});
  });

  it('sem cliente, sem itens', () => {
    expect(validarRascunho(rascunho({ clienteId: null, itens: [] }), HOJE)).toMatchObject({
      cliente: 'orcamento.erroCliente',
      itens: 'orcamento.erroItens',
    });
  });

  it('quantidade acima do limite do tipo e mais de 20 sessões do mesmo serviço', () => {
    expect(validarRascunho(rascunho({ itens: [item({ tipo: 'pacote', quantidade: 11 })] }), HOJE).itens).toBe('orcamento.erroItem');
    expect(
      validarRascunho(rascunho({ itens: [item({ quantidade: 15 }), item({ chave: 'b', quantidade: 6 })] }), HOJE).itens,
    ).toBe('orcamento.erroSessoes');
  });

  it('desconto, validade, sinal e textos', () => {
    expect(validarRascunho(rascunho({ descontoTipo: 'percentual', descontoValor: 101 }), HOJE).desconto).toBeTruthy();
    expect(validarRascunho(rascunho({ descontoTipo: 'valor', descontoValor: 101 }), HOJE).desconto).toBeTruthy();
    expect(validarRascunho(rascunho({ validade: '2026-12-15' }), HOJE).validade).toBeTruthy();
    expect(validarRascunho(rascunho({ validade: somarDias(HOJE, 181) }), HOJE).validade).toBeTruthy();
    expect(validarRascunho(rascunho({ validade: somarDias(HOJE, 180) }), HOJE).validade).toBeUndefined();
    expect(validarRascunho(rascunho({ sinalPercentual: 0 }), HOJE).sinal).toBeTruthy();
    expect(validarRascunho(rascunho({ sinalPercentual: 30 }), HOJE).sinal).toBeUndefined();
    expect(validarRascunho(rascunho({ notaInterna: 'x'.repeat(2001) }), HOJE).textos).toBeTruthy();
  });

  it('a lista vai para o banco só com tipo, id, quantidade e valor', () => {
    expect(paraSalvar([item({ valorUnitario: 12.344 })])).toEqual([{ tipo: 'servico', id: 's1', quantidade: 1, valor_unitario: 12.34 }]);
  });
});

describe('link e WhatsApp', () => {
  it('monta o link e troca as variáveis (só o primeiro nome)', () => {
    const link = linkOrcamento('https://lembre.app/', 'tok');
    expect(link).toBe('https://lembre.app/orcamento/tok');
    expect(
      mensagemWhatsApp('Oi, {cliente}! {clinica}, {total}, até {validade}: {link}', {
        cliente: 'Ana Maria Souza',
        clinica: 'Clínica Exemplo',
        total: 'R$ 765,00',
        validade: '31/12/2026',
        link,
      }),
    ).toBe('Oi, Ana! Clínica Exemplo, R$ 765,00, até 31/12/2026: https://lembre.app/orcamento/tok');
  });

  it('nome do aceite: nome e sobrenome', () => {
    expect(nomeAceiteValido('Ana')).toBe(false);
    expect(nomeAceiteValido('  Ana   Souza ')).toBe(true);
    expect(nomeAceiteValido(`Ana ${'x'.repeat(120)}`)).toBe(false);
  });
});

describe('leitura do link (orcamento_por_token)', () => {
  it('lê o que o banco manda e ignora o resto', () => {
    const o = lerOrcamentoPublico({
      id: 'o1',
      status: 'enviado',
      clinica: { nome: 'Clínica Exemplo', slug: 'clinica-exemplo', logo: null },
      cliente_primeiro_nome: 'Ana',
      profissional: 'Bia Lima',
      validade: '2026-12-31',
      subtotal: 850,
      desconto_tipo: 'percentual',
      desconto_valor: 10,
      total: 765,
      sinal_percentual: 30,
      valor_sinal: 229.5,
      observacoes: null,
      pagamento_escolha: null,
      itens: [{ tipo: 'pacote', nome: 'Pacote', quantidade: 1, valor_unitario: 450, valor_bruto: 450, servicos: [{ nome: 'Limpeza', sessoes: 4 }] }],
    });
    expect(o).toMatchObject({ status: 'enviado', total: 765, sinalPercentual: 30, descontoTipo: 'percentual' });
    expect(o?.itens[0].servicos).toEqual([{ nome: 'Limpeza', sessoes: 4 }]);
  });

  it('nada (token desconhecido) é nulo; situação estranha vira rascunho', () => {
    expect(lerOrcamentoPublico(null)).toBeNull();
    expect(lerOrcamentoPublico({ id: 'x', status: 'outra' })?.status).toBe('rascunho');
  });
});

describe('pagamento online (PR C2)', () => {
  it('escolha na aprovação: online só com a clínica recebendo; com sinal é obrigatória', () => {
    expect(escolhaNaAprovacao({ sinalPercentual: 30, pagamentoOnline: false }, null)).toBe('clinica');
    expect(escolhaNaAprovacao({ sinalPercentual: null, pagamentoOnline: false }, 'online')).toBeNull();
    expect(escolhaNaAprovacao({ sinalPercentual: 30, pagamentoOnline: true }, null)).toBe('falta');
    expect(escolhaNaAprovacao({ sinalPercentual: 30, pagamentoOnline: true }, 'online')).toBe('online');
    expect(escolhaNaAprovacao({ sinalPercentual: null, pagamentoOnline: true }, null)).toBe('clinica');
  });

  it('produto: todo pago online, em parte ou nada', () => {
    expect(pagamentoDoItem({ valorFinal: 100, valorPagoOnline: 100 })).toEqual({ pago: 100, falta: 0, todoOnline: true });
    expect(pagamentoDoItem({ valorFinal: 100, valorPagoOnline: 40 })).toEqual({ pago: 40, falta: 60, todoOnline: false });
    expect(pagamentoDoItem({ valorFinal: 100, valorPagoOnline: 0 })).toEqual({ pago: 0, falta: 100, todoOnline: false });
  });

  it('título da lista pelo que há', () => {
    expect(tituloItens([{ tipo: 'servico' }, { tipo: 'pacote' }])).toBe('orcamento.itens');
    expect(tituloItens([{ tipo: 'produto' }])).toBe('orcamento.itensProdutos');
    expect(tituloItens([{ tipo: 'pacote' }, { tipo: 'produto' }])).toBe('orcamento.itensAmbos');
    expect(tituloItens([])).toBe('orcamento.itens');
  });

  it('o link lê se a clínica recebe online, quanto entrou e se é a dona', () => {
    const o = lerOrcamentoPublico({ id: 'o1', status: 'aguardando_pagamento', pagamento_online: true, valor_pago_online: '229.50', sou_a_cliente: true });
    expect(o).toMatchObject({ pagamentoOnline: true, valorPagoOnline: 229.5, souACliente: true });
    expect(lerOrcamentoPublico({ id: 'o1' })).toMatchObject({ pagamentoOnline: false, valorPagoOnline: 0, souACliente: false });
  });
});
