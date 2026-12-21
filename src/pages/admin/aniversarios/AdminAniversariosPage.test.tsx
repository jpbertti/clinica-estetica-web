// Tela de Aniversários (12.3): tela própria do menu, com o título dela e a
// lista dos aniversariantes da clínica ativa.
import { screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import { hojeLocal } from '@/features/aniversarios/nascimento';
import AdminAniversariosPage from './AdminAniversariosPage';

const hoje = hojeLocal();

beforeEach(() => {
  sb.limpar();
  useAuth.setState({
    userId: 'adm1',
    clinicaAtivaId: 'c1',
    clinicasAcessiveis: [{ clinicaId: 'c1', slug: 'clinica-exemplo', nome: 'Clínica Exemplo', logoUrl: null, papel: 'admin' }],
    hasPermissao: () => true,
    isAdmin: () => true,
  } as never);
  sb.responder((c) => {
    if (c.alvo === 'rpc:aniversariantes') {
      return {
        data: [
          {
            cliente_id: 'cli1', nome: 'Ana Lima', telefone: null, avatar_url: null,
            data_nascimento: `1990-${hoje.slice(5)}`, aniversario: hoje, idade: Number(hoje.slice(0, 4)) - 1990,
            ultima_visita: null, recebe_app: true, tem_email: true, whatsapp_em: null, app_em: null, cupom_codigo: null,
          },
        ],
      };
    }
    if (c.alvo === 'rpc:aniversariantes_sem_data') return { data: 0 };
    if (c.alvo === 'aniversarios_config') return { data: null };
    return undefined;
  });
});

describe('tela de aniversários', () => {
  it('mostra o título próprio e a lista da clínica ativa, sem as abas de retornos', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    abrirTela(
      <QueryClientProvider client={qc}>
        <AdminAniversariosPage />
      </QueryClientProvider>,
      { caminho: '/admin/aniversarios' },
    );
    expect(screen.getByRole('heading', { name: 'Aniversários' })).toBeInTheDocument();
    expect(await screen.findByText('Ana Lima')).toBeInTheDocument();
    expect(arg(sb.de('rpc:aniversariantes')[0], 'rpc').p_clinica).toBe('c1');
    expect(screen.queryByRole('tab', { name: /Retornos/ })).not.toBeInTheDocument();
  });
});
