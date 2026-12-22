// "Ver orçamento" na notificação (11.2): a cliente abre o link do token; a
// equipe abre o orçamento na área em que está. Link fora do formato some.
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import type { NotificationModel } from '@/types/models';
import {
  linkAniversarioDaNotificacao,
  linkAvaliacaoBaixaDaNotificacao,
  linkAvaliarDaNotificacao,
  linkCobrancaDaNotificacao,
  linkOrcamentoDaNotificacao,
  linkOrientacaoDaNotificacao,
} from './UserNotificationsModal';

const ID = '11111111-2222-3333-4444-555555555555';
const TOKEN = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const n = (metadata: unknown, tipo = 'orcamento') => ({ id: 'n1', tipo, metadata }) as unknown as NotificationModel;

describe('link do orçamento na notificação', () => {
  it('a cliente abre pelo token', () => {
    expect(linkOrcamentoDaNotificacao(n({ link: `/orcamento/${TOKEN}`, orcamentoId: ID }), '/perfil')).toBe(`/orcamento/${TOKEN}`);
  });

  it('a equipe abre o orçamento na área dela', () => {
    expect(linkOrcamentoDaNotificacao(n({ orcamentoId: ID, status: 'aprovado' }), '/admin/agenda')).toBe(`/admin/orcamentos/${ID}`);
    expect(linkOrcamentoDaNotificacao(n({ orcamentoId: ID }), '/profissional')).toBe(`/profissional/orcamentos/${ID}`);
    expect(linkOrcamentoDaNotificacao(n({ orcamentoId: ID }), '/perfil')).toBeNull();
  });

  it('link estranho ou outro tipo de aviso não vira botão', () => {
    expect(linkOrcamentoDaNotificacao(n({ link: 'https://exemplo.com/orcamento/x' }), '/perfil')).toBeNull();
    expect(linkOrcamentoDaNotificacao(n({ orcamentoId: '../x' }), '/admin')).toBeNull();
    expect(linkOrcamentoDaNotificacao(n({ orcamentoId: ID }, 'retorno'), '/admin')).toBeNull();
    expect(linkOrcamentoDaNotificacao(n(null), '/admin')).toBeNull();
  });
});

// "Ver link de pagamento" (14.3): a equipe abre o link pago na área em que está.
describe('link de pagamento na notificação', () => {
  it('abre o link na área de quem lê; formato estranho some', () => {
    const aviso = (metadata: unknown, tipo = 'link_pagamento') => ({ id: 'n1', tipo, metadata }) as unknown as NotificationModel;
    expect(linkCobrancaDaNotificacao(aviso({ cobrancaId: ID }), '/admin')).toBe(`/admin/links-pagamento/${ID}`);
    expect(linkCobrancaDaNotificacao(aviso({ cobrancaId: ID }), '/profissional/inicio')).toBe(`/profissional/links-pagamento/${ID}`);
    expect(linkCobrancaDaNotificacao(aviso({ cobrancaId: ID }), '/perfil')).toBeNull();
    expect(linkCobrancaDaNotificacao(aviso({ cobrancaId: '../x' }), '/admin')).toBeNull();
    expect(linkCobrancaDaNotificacao(aviso({ cobrancaId: ID }, 'orcamento'), '/admin')).toBeNull();
  });
});

// "Agendar com o presente" (12.3): a cliente abre a página da clínica com o cupom.
describe('parabéns na notificação', () => {
  it('abre a página da clínica com o cupom; formato estranho some', () => {
    const aviso = (metadata: unknown, tipo = 'aniversario') => ({ id: 'n1', tipo, metadata }) as unknown as NotificationModel;
    expect(linkAniversarioDaNotificacao(aviso({ link: '/c/bela-pele?cupom=ANIVERANA7KX' }))).toBe('/c/bela-pele?cupom=ANIVERANA7KX');
    expect(linkAniversarioDaNotificacao(aviso({ link: '/c/bela-pele' }))).toBe('/c/bela-pele');
    expect(linkAniversarioDaNotificacao(aviso({ link: 'https://exemplo.com/c/x' }))).toBeNull();
    expect(linkAniversarioDaNotificacao(aviso({ link: '/c/x?cupom=<b>' }))).toBeNull();
    expect(linkAniversarioDaNotificacao(aviso({ link: '/c/bela-pele' }, 'retorno'))).toBeNull();
  });
});

// "Ver as orientações" (14.4): a cliente abre a orientação no app.
describe('orientações na notificação', () => {
  it('abre a orientação; formato estranho ou outro tipo some', () => {
    const aviso = (metadata: unknown, tipo = 'orientacoes') => ({ id: 'n1', tipo, metadata }) as unknown as NotificationModel;
    expect(linkOrientacaoDaNotificacao(aviso({ link: `/minhas-orientacoes/${ID}` }))).toBe(`/minhas-orientacoes/${ID}`);
    expect(linkOrientacaoDaNotificacao(aviso({ link: 'https://exemplo.com/minhas-orientacoes/x' }))).toBeNull();
    expect(linkOrientacaoDaNotificacao(aviso({ link: '/minhas-orientacoes/../admin' }))).toBeNull();
    expect(linkOrientacaoDaNotificacao(aviso({ link: `/minhas-orientacoes/${ID}` }, 'retorno'))).toBeNull();
    expect(linkOrientacaoDaNotificacao(aviso(null))).toBeNull();
  });
});

describe('satisfação (12.5) na notificação', () => {
  const aviso = (metadata: unknown, tipo: string) => ({ id: 'n1', tipo, metadata }) as unknown as NotificationModel;

  it('o convite abre a tela de avaliar o atendimento', () => {
    expect(linkAvaliarDaNotificacao(aviso({ link: `/avaliar-atendimento?id=${ID}` }, 'avaliar'))).toBe(
      `/avaliar-atendimento?id=${ID}`,
    );
    expect(linkAvaliarDaNotificacao(aviso({ link: 'https://exemplo.com/avaliar-atendimento?id=x' }, 'avaliar'))).toBeNull();
    expect(linkAvaliarDaNotificacao(aviso({ link: `/avaliar-atendimento?id=${ID}&x=1` }, 'avaliar'))).toBeNull();
    expect(linkAvaliarDaNotificacao(aviso({ link: `/avaliar-atendimento?id=${ID}` }, 'retorno'))).toBeNull();
  });

  it('a nota baixa abre "Para retornar" só para o admin', () => {
    const baixa = aviso({ link: '/admin/dashboard/detalhes/avaliacoes', avaliacaoId: ID }, 'avaliacao_baixa');
    expect(linkAvaliacaoBaixaDaNotificacao(baixa, '/admin')).toBe('/admin/dashboard/detalhes/avaliacoes');
    expect(linkAvaliacaoBaixaDaNotificacao(baixa, '/profissional')).toBeNull();
    expect(linkAvaliacaoBaixaDaNotificacao(aviso({}, 'avaliacao_recebida'), '/admin')).toBeNull();
  });
});
