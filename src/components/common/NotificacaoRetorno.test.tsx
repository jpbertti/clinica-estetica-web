// Notificação de retorno (12.1 e 12.2): o botão Agendar só segue links da área
// da cliente (a clínica ou um serviço dela), nunca um endereço qualquer.
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import type { NotificationModel } from '@/types/models';
import { linkDaNotificacao } from './UserNotificationsModal';

const n = (link: unknown) => ({ id: 'n1', tipo: 'retorno', metadata: { link } }) as unknown as NotificationModel;

describe('link da notificação de retorno', () => {
  it('aceita a clínica e o serviço da clínica', () => {
    expect(linkDaNotificacao(n('/c/bella-estetica'))).toBe('/c/bella-estetica');
    expect(linkDaNotificacao(n('/c/bella-estetica/servico-detalhes?id=0b6f-12ab'))).toBe(
      '/c/bella-estetica/servico-detalhes?id=0b6f-12ab',
    );
  });

  it('recusa endereço de fora, outra rota ou valor que não é texto', () => {
    expect(linkDaNotificacao(n('https://exemplo.com'))).toBeNull();
    expect(linkDaNotificacao(n('//exemplo.com/c/x'))).toBeNull();
    expect(linkDaNotificacao(n('/admin'))).toBeNull();
    expect(linkDaNotificacao(n('/c/x/checkout'))).toBeNull();
    expect(linkDaNotificacao(n(42))).toBeNull();
    expect(linkDaNotificacao(n(undefined))).toBeNull();
  });
});
