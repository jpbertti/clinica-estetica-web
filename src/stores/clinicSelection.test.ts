// Fase 2, item 2.19 (Banca 28/11, C11): slug inexistente ou clínica inativa.
// A seleção ficava vazia e as telas da clínica abriam sem dados e sem aviso.
// Agora o store diz o que aconteceu e o shell mostra
// "Clínica não encontrada ou indisponível".
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getBySlug = vi.fn();
vi.mock('@/repositories/clinicas', () => ({ clinicasRepo: { getBySlug: (s: string) => getBySlug(s) } }));

import { useClinicSelection } from './clinicSelection';

const ativa = { id: 'c1', slug: 'bella', ativo: true };

beforeEach(() => {
  getBySlug.mockReset();
  useClinicSelection.setState({ id: null, slug: null, clinica: null, loading: false, status: null, slugPedido: null });
});

describe('clinicSelection.setFromSlug', () => {
  it('clínica ativa: status ok', async () => {
    getBySlug.mockResolvedValue(ativa);
    await useClinicSelection.getState().setFromSlug('bella');
    expect(useClinicSelection.getState()).toMatchObject({ id: 'c1', status: 'ok', slugPedido: 'bella' });
  });

  it('slug que não existe: nao_encontrada', async () => {
    getBySlug.mockResolvedValue(null);
    await useClinicSelection.getState().setFromSlug('nao-existe');
    expect(useClinicSelection.getState()).toMatchObject({ id: null, status: 'nao_encontrada', slugPedido: 'nao-existe' });
  });

  it('clínica inativa: nao_encontrada', async () => {
    getBySlug.mockResolvedValue({ ...ativa, ativo: false });
    await useClinicSelection.getState().setFromSlug('bella');
    expect(useClinicSelection.getState().status).toBe('nao_encontrada');
  });

  it('falha de rede: erro (dá para tentar de novo)', async () => {
    getBySlug.mockRejectedValue(new TypeError('Failed to fetch'));
    await useClinicSelection.getState().setFromSlug('bella');
    expect(useClinicSelection.getState()).toMatchObject({ status: 'erro', slugPedido: 'bella' });
  });
});

describe('shell do cliente', () => {
  it('mostra a tela de clínica indisponível no lugar da página', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/layouts/UsuarioShell.tsx'), 'utf8');
    expect(src).toMatch(/ClinicaIndisponivel/);
    expect(src).toMatch(/status === 'nao_encontrada'/);
  });
});
