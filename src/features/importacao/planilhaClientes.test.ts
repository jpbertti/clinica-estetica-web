// Fase 5, item 5.4: leitura da planilha de clientes antes de importar.
import { describe, expect, it } from 'vitest';
import {
  adivinharColunas,
  decodificar,
  lerCsv,
  linhasParaImportar,
  modeloCsv,
  relatorioCsv,
  validarLinhas,
} from './planilhaClientes';

const bytes = (s: string, enc: 'utf8' | 'latin1' = 'utf8') =>
  enc === 'utf8' ? new TextEncoder().encode(s).buffer : Uint8Array.from([...s].map((c) => c.charCodeAt(0))).buffer;

describe('decodificar', () => {
  it('UTF-8 (com ou sem BOM)', () => {
    expect(decodificar(bytes('﻿João;Conceição'))).toBe('João;Conceição');
    expect(decodificar(bytes('Márcia'))).toBe('Márcia');
  });

  it('CSV salvo pelo Excel em português (Windows-1252) mantém os acentos', () => {
    expect(decodificar(bytes('João;Conceição', 'latin1'))).toBe('João;Conceição');
  });
});

describe('lerCsv', () => {
  it('separador ponto e vírgula (Excel em português)', () => {
    expect(lerCsv('Nome;Telefone\nAna;11 99999-0000\n')).toEqual([
      ['Nome', 'Telefone'],
      ['Ana', '11 99999-0000'],
    ]);
  });

  it('vírgula, tab, aspas com separador e aspas dentro, quebra de linha Windows', () => {
    expect(lerCsv('nome,obs\r\n"Lima, Ana","disse ""oi"""\r\n')).toEqual([
      ['nome', 'obs'],
      ['Lima, Ana', 'disse "oi"'],
    ]);
    expect(lerCsv('nome\ttelefone\nBia\t119\n')).toEqual([
      ['nome', 'telefone'],
      ['Bia', '119'],
    ]);
  });

  it('quebra de linha dentro de aspas fica no mesmo campo; linhas vazias somem', () => {
    expect(lerCsv('nome;obs\n\nAna;"linha 1\nlinha 2"\n;\n')).toEqual([
      ['nome', 'obs'],
      ['Ana', 'linha 1\nlinha 2'],
    ]);
  });
});

describe('adivinharColunas', () => {
  it('reconhece os nomes comuns, com e sem acento', () => {
    expect(adivinharColunas(['Nome completo', 'E-mail', 'Celular/WhatsApp', 'CPF', 'Observações'])).toEqual({
      nome: 0,
      email: 1,
      telefone: 2,
      cpf: 3,
      nascimento: null,
      observacoes: 4,
    });
    expect(adivinharColunas(['cliente', 'fone', 'mail', 'documento', 'anotacoes'])).toEqual({
      nome: 0,
      email: 2,
      telefone: 1,
      cpf: 3,
      nascimento: null,
      observacoes: 4,
    });
  });

  it('acha a coluna da data de nascimento (12.3)', () => {
    expect(adivinharColunas(['Nome', 'Data de nascimento']).nascimento).toBe(1);
    expect(adivinharColunas(['Nome', 'Aniversário']).nascimento).toBe(1);
    expect(adivinharColunas(['Nome', 'Nasc.']).nascimento).toBe(1);
  });

  it('coluna que não existe fica de fora', () => {
    expect(adivinharColunas(['Nome', 'Idade'])).toEqual({
      nome: 0,
      email: null,
      telefone: null,
      cpf: null,
      nascimento: null,
      observacoes: null,
    });
  });
});

describe('validarLinhas', () => {
  const MAPA = { nome: 0, email: 1, telefone: 2, cpf: 3, nascimento: null, observacoes: null };
  const cab = ['nome', 'email', 'telefone', 'cpf'];

  it('linha certa, com o número da linha no arquivo', () => {
    const [l] = validarLinhas([cab, ['Ana Lima', 'ana@x.com', '(11) 99999-0000', '529.982.247-25']], MAPA);
    expect(l).toMatchObject({
      linha: 2,
      nome: 'Ana Lima',
      email: 'ana@x.com',
      telefone: '11999990000',
      cpf: '52998224725',
      erros: [],
    });
  });

  it('telefone com +55 perde o código do país', () => {
    const [l] = validarLinhas([cab, ['Ana', '', '+55 11 99999-0000', '']], MAPA);
    expect(l.telefone).toBe('11999990000');
    expect(l.erros).toEqual([]);
  });

  it('aponta cada problema', () => {
    const ls = validarLinhas(
      [
        cab,
        ['', 'a@x.com', '', ''],
        ['Bia', 'sem-arroba', '', ''],
        ['Cia', '', '1234', ''],
        ['Dani', '', '11999990001', '111.111.111-11'],
        ['Eva', '', '', ''],
      ],
      MAPA,
    );
    expect(ls.map((l) => l.erros)).toEqual([
      ['importarClientes.errNome'],
      ['importarClientes.errEmail'],
      ['importarClientes.errTelefone'],
      ['importarClientes.errCpf'],
      ['importarClientes.errContato'],
    ]);
  });

  it('repetida na planilha (telefone, e-mail ou CPF): aponta a primeira', () => {
    const ls = validarLinhas(
      [
        cab,
        ['Ana', 'ana@x.com', '11999990000', ''],
        ['Ana de novo', '', '(11) 99999-0000', ''],
        ['Outra', 'ANA@x.com', '', ''],
      ],
      MAPA,
    );
    expect(ls[1].repetidaDe).toBe(2);
    expect(ls[2].repetidaDe).toBe(2);
    expect(ls[0].repetidaDe).toBeUndefined();
  });

  it('data de nascimento: DD/MM/AAAA ou AAAA-MM-DD; vazia passa; inválida ou futura dá erro', () => {
    const mapa = { nome: 0, email: null, telefone: 1, cpf: null, nascimento: 2, observacoes: null };
    const ls = validarLinhas(
      [
        ['nome', 'telefone', 'nascimento'],
        ['Ana', '11999990000', '15/03/1990'],
        ['Bia', '11999990001', '1985-7-4'],
        ['Cia', '11999990002', ''],
        ['Dani', '11999990003', '31/02/1990'],
        ['Eva', '11999990004', '01/01/2999'],
        ['Fer', '11999990005', 'março'],
      ],
      mapa,
    );
    expect(ls.map((l) => l.nascimento)).toEqual(['1990-03-15', '1985-07-04', null, '1990-02-31', '2999-01-01', null]);
    expect(ls.map((l) => l.erros)).toEqual([
      [],
      [],
      [],
      ['importarClientes.errNascimento'],
      ['importarClientes.errNascimento'],
      ['importarClientes.errNascimento'],
    ]);
  });
});

describe('linhasParaImportar', () => {
  it('só as sem erro e não repetidas, no formato do banco', () => {
    const ls = validarLinhas(
      [
        ['nome', 'telefone'],
        ['Ana', '11999990000'],
        ['', '11999990001'],
        ['Ana 2', '11999990000'],
      ],
      { nome: 0, email: null, telefone: 1, cpf: null, nascimento: null, observacoes: null },
    );
    expect(linhasParaImportar(ls)).toEqual([
      { linha: 2, nome: 'Ana', email: null, telefone: '11999990000', cpf: null, nascimento: null, observacoes: null },
    ]);
  });
});

describe('arquivos de apoio', () => {
  it('modelo tem as colunas na ordem e um exemplo', () => {
    const [cab, ex] = lerCsv(modeloCsv());
    expect(cab).toEqual(['Nome', 'E-mail', 'Telefone', 'CPF', 'Nascimento', 'Observações']);
    expect(ex).toHaveLength(6);
  });

  it('relatório: uma linha por resultado, com aspas quando precisa', () => {
    const csv = relatorioCsv([
      { linha: 2, nome: 'Lima; Ana', resultado: 'Criado', motivo: '' },
      { linha: 3, nome: 'Bia', resultado: 'Erro', motivo: 'CPF "inválido"' },
    ]);
    expect(lerCsv(csv)).toEqual([
      ['Linha', 'Nome', 'Resultado', 'Motivo'],
      ['2', 'Lima; Ana', 'Criado', ''],
      ['3', 'Bia', 'Erro', 'CPF "inválido"'],
    ]);
  });
});
