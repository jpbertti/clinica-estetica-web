// 11.2: o plano de tratamento de um orçamento aprovado é um modelo de pacote
// oculto (pacotes_templates.orcamento_id). Ele não entra no catálogo da
// clínica: nem na lista de pacotes do admin, nem nas telas de agendar,
// promoções e vínculos, que leem pela mesma função.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { chamou, sb } from '@/test/supabaseMock';
import { packagesRepo } from './packages';

beforeEach(() => sb.limpar());

describe('listTemplates (catálogo de pacotes)', () => {
  it('deixa de fora o plano de tratamento dos orçamentos', async () => {
    sb.responder({ pacotes_templates: { data: [] } });
    await packagesRepo.listTemplates('cli-1', false);
    const [c] = sb.de('pacotes_templates');
    expect(chamou(c, 'is', 'orcamento_id', null)).toBe(true);
    expect(chamou(c, 'eq', 'clinica_id', 'cli-1')).toBe(true);
  });

  it('só ativos, quando pedido', async () => {
    sb.responder({ pacotes_templates: { data: [] } });
    await packagesRepo.listTemplates('cli-1', true);
    const [c] = sb.de('pacotes_templates');
    expect(chamou(c, 'is', 'orcamento_id', null)).toBe(true);
    expect(chamou(c, 'eq', 'ativo', true)).toBe(true);
  });
});
