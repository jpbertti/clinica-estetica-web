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

// O jsdom do Vitest não traz localStorage: um em memória basta.
const guardado = new Map<string, string>();
Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => void guardado.set(k, v),
    removeItem: (k: string) => void guardado.delete(k),
  },
});

beforeEach(() => {
  getBySlug.mockReset();
  guardado.clear();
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

describe('clinicSelection: memória do aparelho (item 3.5)', () => {
  it('guarda o slug da clínica escolhida', async () => {
    getBySlug.mockResolvedValue(ativa);
    await useClinicSelection.getState().setFromSlug('bella');
    expect(guardado.get('selected_clinic_slug')).toBe('bella');
  });

  it('mesma clínica de novo: não busca outra vez', async () => {
    getBySlug.mockResolvedValue(ativa);
    await useClinicSelection.getState().setFromSlug('bella');
    const c = await useClinicSelection.getState().setFromSlug('bella');
    expect(getBySlug).toHaveBeenCalledTimes(1);
    expect(c).toEqual(ativa);
  });

  it('slug vazio: não faz nada', async () => {
    expect(await useClinicSelection.getState().setFromSlug('')).toBeNull();
    expect(getBySlug).not.toHaveBeenCalled();
  });

  it('clínica que sumiu: apaga o slug guardado', async () => {
    guardado.set('selected_clinic_slug', 'bella');
    getBySlug.mockResolvedValue(null);
    await useClinicSelection.getState().setFromSlug('bella');
    expect(guardado.has('selected_clinic_slug')).toBe(false);
  });

  it('ao abrir o app, volta para a clínica guardada', async () => {
    guardado.set('selected_clinic_slug', 'bella');
    getBySlug.mockResolvedValue(ativa);
    await useClinicSelection.getState().restoreFromStorage();
    expect(getBySlug).toHaveBeenCalledWith('bella');
    expect(useClinicSelection.getState().id).toBe('c1');
  });

  it('nada guardado: não busca', async () => {
    await useClinicSelection.getState().restoreFromStorage();
    expect(getBySlug).not.toHaveBeenCalled();
  });

  it('limpar: esquece a clínica e o slug guardado', async () => {
    getBySlug.mockResolvedValue(ativa);
    await useClinicSelection.getState().setFromSlug('bella');
    useClinicSelection.getState().clear();
    expect(useClinicSelection.getState()).toMatchObject({ id: null, slug: null, clinica: null, status: null });
    expect(guardado.has('selected_clinic_slug')).toBe(false);
  });

  it('enquanto busca, marca carregando', async () => {
    let soltar!: (v: unknown) => void;
    getBySlug.mockReturnValue(new Promise((r) => (soltar = r)));
    const p = useClinicSelection.getState().setFromSlug('bella');
    expect(useClinicSelection.getState().loading).toBe(true);
    soltar(ativa);
    await p;
    expect(useClinicSelection.getState().loading).toBe(false);
  });
});

describe('shell do cliente', () => {
  it('mostra a tela de clínica indisponível no lugar da página', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/layouts/UsuarioShell.tsx'), 'utf8');
    expect(src).toMatch(/ClinicaIndisponivel/);
    expect(src).toMatch(/status === 'nao_encontrada'/);
  });
});
