// "Ver orçamento" na notificação (11.2): a cliente abre o link do token; a
// equipe abre o orçamento na área em que está. Link fora do formato some.
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import type { NotificationModel } from '@/types/models';
import { linkOrcamentoDaNotificacao } from './UserNotificationsModal';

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
