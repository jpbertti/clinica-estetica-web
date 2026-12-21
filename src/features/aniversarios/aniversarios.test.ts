// Regras da tela de aniversariantes (12.3), as mesmas do banco.
import { describe, expect, it } from 'vitest';
import {
  CONFIG_ANIVERSARIO_PADRAO,
  aniversarioEm,
  erroConfig,
  fazAniversarioHoje,
  idadeEm,
  intervaloDoPeriodo,
  jaEnviado,
  lerResultado,
  nascimentoDeTexto,
  nascimentoValido,
  somarDias,
  textoComLink,
  textoPresente,
} from './aniversarios';

describe('intervaloDoPeriodo', () => {
  it('hoje, próximos 7 dias, este mês inteiro e o mês que vem', () => {
    expect(intervaloDoPeriodo('hoje', '2026-12-20')).toEqual({ de: '2026-12-20', ate: '2026-12-20' });
    expect(intervaloDoPeriodo('semana', '2026-12-28')).toEqual({ de: '2026-12-28', ate: '2027-01-03' });
    expect(intervaloDoPeriodo('mes', '2026-12-20')).toEqual({ de: '2026-12-01', ate: '2026-12-31' });
    expect(intervaloDoPeriodo('proximo', '2026-12-20')).toEqual({ de: '2027-01-01', ate: '2027-01-31' });
    expect(intervaloDoPeriodo('proximo', '2028-01-31')).toEqual({ de: '2028-02-01', ate: '2028-02-29' });
  });

  it('somarDias atravessa mês e ano', () => {
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('aniversário e idade', () => {
  it('29/02 vira 28/02 em ano que não é bissexto', () => {
    expect(aniversarioEm('2000-02-29', 2027)).toBe('2027-02-28');
    expect(aniversarioEm('2000-02-29', 2028)).toBe('2028-02-29');
    expect(aniversarioEm('1990-07-04', 2026)).toBe('2026-07-04');
  });

  it('faz aniversário hoje', () => {
    expect(fazAniversarioHoje('1990-12-20', '2026-12-20')).toBe(true);
    expect(fazAniversarioHoje('1990-12-21', '2026-12-20')).toBe(false);
    expect(fazAniversarioHoje(null, '2026-12-20')).toBe(false);
    expect(fazAniversarioHoje('2000-02-29', '2027-02-28')).toBe(true);
  });

  it('idade antes e depois do aniversário no ano', () => {
    expect(idadeEm('1990-12-20', '2026-12-19')).toBe(35);
    expect(idadeEm('1990-12-20', '2026-12-20')).toBe(36);
  });
});

describe('data de nascimento', () => {
  it('vazia vale (é opcional); fora de 1900 até hoje ou data que não existe, não', () => {
    expect(nascimentoValido('', '2026-12-20')).toBe(true);
    expect(nascimentoValido('1990-03-15', '2026-12-20')).toBe(true);
    expect(nascimentoValido('1899-12-31', '2026-12-20')).toBe(false);
    expect(nascimentoValido('2026-12-21', '2026-12-20')).toBe(false);
    expect(nascimentoValido('1990-02-31', '2026-12-20')).toBe(false);
    expect(nascimentoValido('15/03/1990', '2026-12-20')).toBe(false);
  });

  it('texto da planilha vira AAAA-MM-DD', () => {
    expect(nascimentoDeTexto(' 15/03/1990 ')).toBe('1990-03-15');
    expect(nascimentoDeTexto('5/3/1990')).toBe('1990-03-05');
    expect(nascimentoDeTexto('05.03.1990')).toBe('1990-03-05');
    expect(nascimentoDeTexto('1990-3-5')).toBe('1990-03-05');
    expect(nascimentoDeTexto('')).toBe('');
    expect(nascimentoDeTexto('março de 1990')).toBeNull();
  });
});

describe('presente e configuração', () => {
  it('texto do presente como o banco escreve', () => {
    expect(textoPresente('percentual', 10)).toBe('10% de desconto');
    expect(textoPresente('percentual', 12.5)).toBe('12,5% de desconto');
    expect(textoPresente('reais', 20)).toBe('R$ 20,00 de desconto');
  });

  it('erros da configuração', () => {
    const c = CONFIG_ANIVERSARIO_PADRAO;
    expect(erroConfig(c)).toBeNull();
    expect(erroConfig({ ...c, presenteValor: 0 })).toBe('aniversarios.erroValor');
    expect(erroConfig({ ...c, presenteValor: 101 })).toBe('aniversarios.erroValor');
    expect(erroConfig({ ...c, presenteTipo: 'reais', presenteValor: 150 })).toBeNull();
    expect(erroConfig({ ...c, presenteDias: 5 })).toBe('aniversarios.erroDias');
    expect(erroConfig({ ...c, textoPresente: '  ' })).toBe('aniversarios.erroTexto');
    expect(erroConfig({ ...c, textoSemPresente: 'x'.repeat(501) })).toBe('aniversarios.erroTexto');
    // Sem presente, o valor não importa.
    expect(erroConfig({ ...c, presenteAtivo: false, presenteValor: 0 })).toBeNull();
  });
});

describe('envio', () => {
  it('troca {{link}} pelo endereço completo', () => {
    expect(textoComLink('Oi! {{link}}', 'https://app.exemplo.com', '/c/bela?cupom=ANIVERANA7KX')).toBe(
      'Oi! https://app.exemplo.com/c/bela?cupom=ANIVERANA7KX',
    );
  });

  it('já enviado por algum canal', () => {
    expect(jaEnviado({ whatsappEm: null, appEm: null })).toBe(false);
    expect(jaEnviado({ whatsappEm: '2026-12-20T10:00:00Z', appEm: null })).toBe(true);
  });

  it('lê o retorno de enviar_parabens', () => {
    const r = lerResultado({
      envio_id: 'e1',
      canal: 'app',
      aniversario: '2026-12-20',
      idade: 36,
      codigo: 'ANIVERANA7KX',
      tipo: 'percentual',
      valor: 10,
      validade: '2027-01-19',
      email: true,
      link: '/c/bela?cupom=ANIVERANA7KX',
      texto: 'Feliz aniversário! {{link}}',
    });
    expect(r).toMatchObject({ envioId: 'e1', canal: 'app', codigo: 'ANIVERANA7KX', tipo: 'percentual', valor: 10, email: true });
    expect(lerResultado({ canal: 'whatsapp', codigo: null, tipo: null, valor: null })).toMatchObject({
      canal: 'whatsapp',
      codigo: null,
      tipo: null,
      valor: null,
      email: false,
    });
  });
});
