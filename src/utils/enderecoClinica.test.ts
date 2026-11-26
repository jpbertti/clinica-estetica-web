import { describe, it, expect } from 'vitest';
import { enderecoEmLinhas } from './enderecoClinica';

describe('enderecoEmLinhas', () => {
  it('usa as partes separadas quando existem', () => {
    expect(
      enderecoEmLinhas({ rua: 'Avenida Paulista', numero: '1500', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'sp' }),
    ).toEqual({ linha1: 'Avenida Paulista, 1500, Bela Vista', linha2: 'São Paulo, SP' });
  });

  it('parte o texto salvo e tira cidade e UF do fim', () => {
    expect(
      enderecoEmLinhas({
        endereco: 'Avenida Paulista, 1500 - Bela Vista - São Paulo - SP',
        cidade: 'São Paulo',
        uf: 'SP',
      }),
    ).toEqual({ linha1: 'Avenida Paulista, 1500, Bela Vista', linha2: 'São Paulo, SP' });
  });

  it('texto só com cidade e UF fica só na segunda linha', () => {
    expect(enderecoEmLinhas({ endereco: 'São Paulo - SP', cidade: 'São Paulo', uf: 'SP' })).toEqual({
      linha1: null,
      linha2: 'São Paulo, SP',
    });
  });

  it('sem endereço mostra só cidade e UF', () => {
    expect(enderecoEmLinhas({ endereco: null, cidade: 'Rio de Janeiro', uf: 'RJ' })).toEqual({
      linha1: null,
      linha2: 'Rio de Janeiro, RJ',
    });
  });

  it('sem nada volta duas linhas vazias', () => {
    expect(enderecoEmLinhas({})).toEqual({ linha1: null, linha2: null });
  });
});
