// Fase 4, item 4.3: a aba de acessos ao prontuário do admin.
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { AcessosProntuario } from './AcessosProntuario';

beforeEach(() => sb.limpar());

describe('aba Acessos', () => {
  it('lista quem abriu e quem mudou o prontuário', async () => {
    sb.responder({
      'rpc:listar_acessos_prontuario': {
        data: [
          { criado_em: '2026-12-05T13:00:00Z', usuario_id: 'p1', usuario_nome: 'Ana Lima', recurso: 'ficha', recurso_id: 'f1', acao: 'ver' },
          { criado_em: '2026-12-05T12:00:00Z', usuario_id: null, usuario_nome: null, recurso: 'fotos', recurso_id: 's1', acao: 'excluir' },
        ],
      },
    });
    render(<AcessosProntuario clinicaId="c1" clienteId="cli1" />);
    expect(await screen.findByText('Ana Lima')).toBeInTheDocument();
    expect(screen.getByText('abriu a ficha de anamnese')).toBeInTheDocument();
    expect(screen.getByText('Usuário removido')).toBeInTheDocument();
    expect(screen.getByText('excluiu um álbum de fotos')).toBeInTheDocument();
  });

  it('ninguém acessou ainda', async () => {
    sb.responder({ 'rpc:listar_acessos_prontuario': { data: [] } });
    render(<AcessosProntuario clinicaId="c1" clienteId="cli1" />);
    expect(await screen.findByText('Ninguém acessou o prontuário ainda')).toBeInTheDocument();
  });

  it('sem permissão: mostra o motivo', async () => {
    sb.responder({
      'rpc:listar_acessos_prontuario': {
        error: { message: 'Só o administrador da clínica vê os acessos ao prontuário.', code: '42501' },
      },
    });
    render(<AcessosProntuario clinicaId="c1" clienteId="cli1" />);
    expect(await screen.findByText(/administrador|permissão|carregar/i)).toBeInTheDocument();
  });
});
