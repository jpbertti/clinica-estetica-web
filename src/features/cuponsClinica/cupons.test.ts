// Regras puras do cupom da clínica (12.8): código, situação e abas,
// validação do formulário, argumentos do banco, leitura da prévia e o link.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  abaDoCupom,
  argumentosDoRascunho,
  chaveMotivo,
  contagemUsos,
  esquecerCupomDoLink,
  guardarCupomDoLink,
  lerCupomDoLink,
  lerResultado,
  linkDoCupom,
  normalizarCodigo,
  preencher,
  situacaoCupom,
  textoDesconto,
  validarCupom,
  type RascunhoCupom,
} from './cupons';

const rascunho = (p: Partial<RascunhoCupom> = {}): RascunhoCupom => ({
  codigo: 'VERAO10',
  descricao: '',
  tipo: 'percentual',
  valor: 10,
  inicio: '2027-01-01',
  fim: '',
  maxUsos: '',
  maxPorCliente: '1',
  primeiraVisita: false,
  valeAvulso: true,
  todosServicos: true,
  servicos: [],
  valePacote: false,
  todosPacotes: true,
  pacotes: [],
  clienteId: null,
  ...p,
});

describe('código', () => {
  it('maiúsculas, sem acento, espaço ou símbolo, até 20', () => {
    expect(normalizarCodigo(' verão 10! ')).toBe('VERAO10');
    expect(normalizarCodigo('a'.repeat(30))).toHaveLength(20);
  });
});

describe('situação e abas', () => {
  const c = { ativo: true, inicio: '2027-01-01', fim: '2027-01-31' as string | null, maxUsos: 5 as number | null };
  it('desativado, vencido, esgotado, a começar e ativo', () => {
    expect(situacaoCupom({ ...c, ativo: false }, 0, '2027-01-10')).toBe('inativo');
    expect(situacaoCupom(c, 0, '2027-02-01')).toBe('vencido');
    expect(situacaoCupom(c, 5, '2027-01-10')).toBe('esgotado');
    expect(situacaoCupom(c, 0, '2026-12-20')).toBe('agendado');
    expect(situacaoCupom({ ...c, fim: null, maxUsos: null }, 99, '2027-06-01')).toBe('ativo');
  });
  it('ativo e a começar ficam em Ativos; o resto em Encerrados', () => {
    expect(abaDoCupom('ativo')).toBe('ativos');
    expect(abaDoCupom('agendado')).toBe('ativos');
    expect(abaDoCupom('esgotado')).toBe('encerrados');
    expect(abaDoCupom('vencido')).toBe('encerrados');
    expect(abaDoCupom('inativo')).toBe('encerrados');
  });
});

describe('formulário', () => {
  it('rascunho válido não tem erro', () => {
    expect(validarCupom(rascunho())).toEqual({});
  });
  it('código curto, % acima de 100, fim antes do início, limites e serviços', () => {
    const e = validarCupom(
      rascunho({ codigo: 'AB', valor: 120, fim: '2026-12-31', maxUsos: '0', maxPorCliente: '1001', todosServicos: false }),
    );
    expect(e).toEqual({
      codigo: 'cupomClinica.erro.codigo',
      valor: 'cupomClinica.erro.valorPct',
      fim: 'cupomClinica.erro.fim',
      maxUsos: 'cupomClinica.erro.maxUsos',
      maxPorCliente: 'cupomClinica.erro.maxPorCliente',
      servicos: 'cupomClinica.erro.servicos',
    });
  });
  it('onde vale: pelo menos um lugar; a lista só conta onde vale', () => {
    expect(validarCupom(rascunho({ valeAvulso: false, valePacote: false })).onde).toBe('cupomClinica.erro.onde');
    expect(validarCupom(rascunho({ valeAvulso: false, valePacote: true, todosServicos: false }))).toEqual({});
    expect(validarCupom(rascunho({ valePacote: true, todosPacotes: false })).pacotes).toBe('cupomClinica.erro.pacotes');
    expect(validarCupom(rascunho({ valePacote: true, todosPacotes: false, pacotes: ['p1'] }))).toEqual({});
  });
  it('em reais aceita mais de 100 e recusa zero', () => {
    expect(validarCupom(rascunho({ tipo: 'reais', valor: 150 }))).toEqual({});
    expect(validarCupom(rascunho({ tipo: 'reais', valor: null })).valor).toBe('cupomClinica.erro.valorReais');
  });
  it('argumentos: vazio vira sem limite; todos os serviços vai sem lista', () => {
    const a = argumentosDoRascunho(rascunho({ codigo: 'verao10', maxPorCliente: '', fim: '2027-01-31' }));
    expect(a).toMatchObject({ p_codigo: 'VERAO10', p_tipo: 'percentual', p_valor: 10, p_fim: '2027-01-31', p_max_por_cliente: null });
    expect(a.p_servicos).toBeUndefined();
    expect(a.p_max_usos).toBeUndefined();
    const b = argumentosDoRascunho(rascunho({ todosServicos: false, servicos: ['s1'], maxUsos: '50', clienteId: 'cli1' }));
    expect(b).toMatchObject({ p_servicos: ['s1'], p_max_usos: 50, p_max_por_cliente: 1, p_cliente: 'cli1' });
  });
  it('argumentos: onde vale; listas só onde vale e quando não é "todos"', () => {
    expect(argumentosDoRascunho(rascunho())).toMatchObject({ p_vale_avulso: true, p_vale_pacote: false });
    expect(argumentosDoRascunho(rascunho()).p_pacotes).toBeUndefined();
    const so = argumentosDoRascunho(
      rascunho({ valeAvulso: false, todosServicos: false, servicos: ['s1'], valePacote: true, todosPacotes: false, pacotes: ['p1'] }),
    );
    expect(so).toMatchObject({ p_vale_avulso: false, p_vale_pacote: true, p_pacotes: ['p1'] });
    expect(so.p_servicos).toBeUndefined();
    expect(argumentosDoRascunho(rascunho({ valePacote: true, pacotes: ['p1'] })).p_pacotes).toBeUndefined();
  });
});

describe('prévia do banco', () => {
  it('lê o resultado e o motivo', () => {
    expect(
      lerResultado({ ok: true, codigo: 'VERAO10', tipo: 'percentual', valor: 10, valor_original: 180, desconto: 18, total: 162 }),
    ).toEqual({ ok: true, cupom: { codigo: 'VERAO10', tipo: 'percentual', valor: 10, valorOriginal: 180, desconto: 18, total: 162 } });
    expect(lerResultado({ ok: false, motivo: 'vencido' })).toEqual({ ok: false, motivo: 'vencido' });
    expect(lerResultado(null)).toEqual({ ok: false, motivo: 'nao_encontrado' });
  });
  it('motivo desconhecido cai em "não encontrado"', () => {
    expect(chaveMotivo('esgotado')).toBe('cupomClinica.motivo.esgotado');
    expect(chaveMotivo('so_avulso')).toBe('cupomClinica.motivo.so_avulso');
    expect(chaveMotivo('outro_pacote')).toBe('cupomClinica.motivo.outro_pacote');
    expect(chaveMotivo('xyz')).toBe('cupomClinica.motivo.nao_encontrado');
  });
});

describe('controle de usos', () => {
  it('conta por lugar, separa os devolvidos e diz quanto resta', () => {
    const usos = [
      { pacoteContratadoId: null, devolvidoMotivo: null },
      { pacoteContratadoId: 'ct1', devolvidoMotivo: null },
      { pacoteContratadoId: null, devolvidoMotivo: 'cancelado' },
    ];
    expect(contagemUsos(usos, 50)).toEqual({ ativos: 2, avulso: 1, pacote: 1, devolvidos: 1, restam: 48 });
    expect(contagemUsos(usos, null).restam).toBeNull();
    expect(contagemUsos(usos, 1).restam).toBe(0);
  });
});

describe('divulgação', () => {
  it('texto do desconto, link e mensagem', () => {
    expect(textoDesconto('percentual', 10)).toBe('10%');
    expect(textoDesconto('percentual', 7.5)).toBe('7,5%');
    expect(textoDesconto('reais', 20)).toMatch(/^R\$\s20,00$/);
    expect(linkDoCupom('https://app.exemplo.com/', 'bella', 'VERAO10')).toBe('https://app.exemplo.com/c/bella?cupom=VERAO10');
    expect(preencher('Use {codigo} na {clinica}{x}', { codigo: 'A1B', clinica: 'Bella' })).toBe('Use A1B na Bella{x}');
  });
});

describe('código do link', () => {
  beforeEach(() => sessionStorage.clear());
  it('guarda por clínica, normalizado, e esquece', () => {
    guardarCupomDoLink('bella', 'verao10');
    expect(lerCupomDoLink('bella')).toBe('VERAO10');
    expect(lerCupomDoLink('outra')).toBeNull();
    esquecerCupomDoLink('bella');
    expect(lerCupomDoLink('bella')).toBeNull();
  });
  it('código curto não é guardado', () => {
    guardarCupomDoLink('bella', 'a');
    expect(lerCupomDoLink('bella')).toBeNull();
  });
});
