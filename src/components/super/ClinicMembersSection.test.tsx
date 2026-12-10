// Super admin: remover a verificação em duas etapas de quem perdeu o celular.
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { arg, sb } from '@/test/supabaseMock';
import { ClinicMembersSection } from './ClinicMembersSection';

beforeEach(() => {
  sb.limpar();
  sb.responder({
    profissional_clinicas: {
      data: [{ papel: 'admin', profissional: { id: 'u1', nome_completo: 'Ana', email: 'ana@x.com', avatar_url: null } }],
    },
    'rpc:super_remover_2fa': { data: 1 },
  });
});

describe('membros da clínica: remover 2FA', () => {
  it('pede confirmação e chama o banco com o usuário', async () => {
    const t = abrirTela(<ClinicMembersSection clinicaId="c1" />);
    await t.user.click(await screen.findByRole('button', { name: 'Remover 2FA: Ana' }));
    expect(sb.de('rpc:super_remover_2fa')).toHaveLength(0);
    await t.user.click(screen.getByRole('button', { name: 'Remover 2FA' }));
    await waitFor(() => expect(sb.de('rpc:super_remover_2fa')).toHaveLength(1));
    expect(arg(sb.de('rpc:super_remover_2fa')[0], 'rpc')).toEqual({ p_usuario: 'u1' });
  });
});
