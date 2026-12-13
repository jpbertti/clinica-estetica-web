// Auditoria 12/12, V8: termo assinado não é apagado. O admin invalida, com
// motivo, e o termo continua na ficha marcado como invalidado.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TermoAssinadoModel } from '@/types/models';

const repo = vi.hoisted(() => ({
  termosAssinadosRepo: { invalidar: vi.fn(async () => undefined) },
  termosModeloRepo: { listByClinic: vi.fn(async () => []) },
}));
vi.mock('@/repositories', () => repo);
vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { TermosList } from './TermosList';

const termo = (extra: Partial<TermoAssinadoModel> = {}): TermoAssinadoModel => ({
  id: 't1', clinicaId: 'c1', clienteId: 'cl1', titulo: 'Termo de peeling', conteudoSnapshot: 'Texto',
  assinanteNome: 'Carla Dias', assinaturaImagem: 'data:,', assinadoEm: '2026-12-01T13:00:00Z', ...extra,
});

function montar(termos: TermoAssinadoModel[], canInvalidate = true) {
  const onChanged = vi.fn();
  render(<TermosList termos={termos} canInvalidate={canInvalidate} onOpen={vi.fn()} onNew={vi.fn()} onChanged={onChanged} />);
  return { onChanged, user: userEvent.setup() };
}

beforeEach(() => vi.clearAllMocks());

describe('termos assinados: invalidar em vez de excluir', () => {
  it('não há mais botão de excluir; o admin invalida com motivo', async () => {
    const { onChanged, user } = montar([termo()]);
    expect(screen.queryByTitle('Excluir')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Invalidar termo de peeling' }));
    const confirmar = screen.getByRole('button', { name: 'Invalidar' });
    expect(confirmar).toBeDisabled();
    await user.type(screen.getByLabelText('Motivo'), 'Assinado na ficha errada');
    await user.click(confirmar);
    expect(repo.termosAssinadosRepo.invalidar).toHaveBeenCalledWith('t1', 'Assinado na ficha errada');
    expect(onChanged).toHaveBeenCalled();
  });

  it('termo invalidado aparece marcado, com o motivo, e sem botão de invalidar', () => {
    montar([termo({ invalidadoEm: '2026-12-05T13:00:00Z', motivoInvalidacao: 'Assinado na ficha errada' })]);
    expect(screen.getByText(/Invalidado em/)).toBeInTheDocument();
    expect(screen.getByText(/Assinado na ficha errada/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Invalidar termo/ })).toBeNull();
  });

  it('sem permissão, não aparece o botão', () => {
    montar([termo()], false);
    expect(screen.queryByRole('button', { name: /Invalidar termo/ })).toBeNull();
  });
});
