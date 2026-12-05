// Fase 4, itens 4.2 e 4.3: termos para clínicas e DPA montados com os dados
// da empresa que existirem, sem inventar o que falta.
import { describe, expect, it } from 'vitest';
import { contatoDpo, identificacao, lerEmpresa } from '@/config/empresa';
import { acordoDados, termosClinica, type DocumentoLegal } from './documentos';

const SEM_NADA = lerEmpresa({});
const COMPLETA = lerEmpresa({
  VITE_EMPRESA_RAZAO_SOCIAL: 'Vellora Tecnologia Ltda',
  VITE_EMPRESA_CNPJ: '12.345.678/0001-90',
  VITE_EMPRESA_ENDERECO: 'Rua A, 10, São Paulo - SP',
  VITE_EMPRESA_FORO: 'São Paulo/SP',
  VITE_DPO_NOME: 'Fulano de Tal',
  VITE_DPO_EMAIL: 'dpo@exemplo.com',
});

const texto = (d: DocumentoLegal) =>
  [...d.intro, ...d.secoes.flatMap((s) => [s.titulo, ...s.blocos.flatMap((b) => (typeof b === 'string' ? [b] : b.lista))])].join('\n');

describe('dados da empresa', () => {
  it('sem variáveis: só o nome Vellora, nada inventado', () => {
    expect(identificacao(SEM_NADA)).toBe('Vellora');
    expect(contatoDpo(SEM_NADA)).toBe('pelo canal de suporte da Plataforma');
  });

  it('com variáveis: razão social, CNPJ e endereço', () => {
    expect(identificacao(COMPLETA)).toBe('Vellora Tecnologia Ltda (CNPJ 12.345.678/0001-90, Rua A, 10, São Paulo - SP)');
    expect(contatoDpo(COMPLETA)).toBe('Fulano de Tal, pelo e-mail dpo@exemplo.com');
  });

  it('espaços sobrando contam como vazio', () => {
    expect(identificacao(lerEmpresa({ VITE_EMPRESA_CNPJ: '  ' }))).toBe('Vellora');
    expect(contatoDpo(lerEmpresa({ VITE_DPO_EMAIL: ' dpo@x.com ' }))).toBe('pelo e-mail dpo@x.com');
  });
});

describe('termos para clínicas', () => {
  it('tem o que o plano pede: plano, cobrança, cancelamento, SLA e responsabilidades', () => {
    const t = texto(termosClinica(SEM_NADA));
    for (const trecho of ['30 dias são de teste grátis', '7 dias depois do vencimento', 'sem multa',
      'Não há devolução proporcional', '99,5%', 'não há crédito', '90 dias', 'O que cabe à Clínica',
      'Limite de responsabilidade', 'Acordo de Tratamento de Dados']) {
      expect(t).toContain(trecho);
    }
  });

  it('foro configurado entra no texto; sem ele, a sede do Vellora', () => {
    expect(texto(termosClinica(COMPLETA))).toContain('foro da comarca de São Paulo/SP');
    expect(texto(termosClinica(SEM_NADA))).toContain('foro da comarca da sede do Vellora');
  });

  it('nenhum trecho vazio ou com "undefined"', () => {
    for (const d of [termosClinica(SEM_NADA), acordoDados(SEM_NADA)]) {
      expect(texto(d)).not.toMatch(/undefined|null|\(\)/);
    }
  });
});

describe('DPA', () => {
  it('papéis, suboperadores, incidente, retenção e encarregado', () => {
    const t = texto(acordoDados(COMPLETA));
    for (const trecho of ['controladora', 'operador', 'Supabase', 'Vercel', 'Asaas', 'Sentry', 'PostHog',
      'Cloudflare', 'em até 48 horas', '3 dias úteis', 'registro de acesso ao prontuário é guardado por 5 anos',
      'Fulano de Tal, pelo e-mail dpo@exemplo.com']) {
      expect(t).toContain(trecho);
    }
  });
});
