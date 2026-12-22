// "Tenho um cupom" na confirmação: confere pela prévia (serviço ou pacote),
// sem gravar; mostra o motivo; tira sem ir ao banco; o código do link confere
// sozinho uma vez.
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { CupomNaConfirmacao, type AlvoCupom } from './CupomNaConfirmacao';

const OK = { ok: true, codigo: 'VERAO10', tipo: 'percentual', valor: 10, valor_original: 600, desconto: 60, total: 540 };
let previa: { data?: unknown; error?: unknown };
const onMudou = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  previa = { data: OK };
  sb.responder((c) => (c.alvo === 'rpc:previa_cupom_clinica' ? previa : undefined));
});

const abrir = (alvo: AlvoCupom = { pacoteId: 'pac1' }, codigoDoLink?: string) =>
  abrirTela(<CupomNaConfirmacao clinicaId="c1" alvo={alvo} codigoDoLink={codigoDoLink} onMudou={onMudou} />);

describe('cupom na confirmação', () => {
  it('confere pelo pacote e avisa a tela do novo total, sem gravar', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('button', { name: 'Tenho um cupom' }));
    await t.user.type(screen.getByLabelText('Código do cupom'), 'verao10');
    await t.user.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() => expect(sb.de('rpc:previa_cupom_clinica')).toHaveLength(1));
    expect(arg(sb.de('rpc:previa_cupom_clinica')[0], 'rpc')).toEqual({ p_clinica: 'c1', p_codigo: 'VERAO10', p_pacote: 'pac1' });
    expect(await screen.findByText('Cupom VERAO10')).toBeInTheDocument();
    expect(onMudou).toHaveBeenLastCalledWith({
      codigo: 'VERAO10',
      tipo: 'percentual',
      valor: 10,
      valorOriginal: 600,
      desconto: 60,
      total: 540,
    });
    expect(sb.consultas.filter((c) => c.alvo.startsWith('rpc:aplicar'))).toHaveLength(0);
  });

  it('confere pelo serviço avulso', async () => {
    const t = abrir({ servicoId: 's1' });
    await t.user.click(screen.getByRole('button', { name: 'Tenho um cupom' }));
    await t.user.type(screen.getByLabelText('Código do cupom'), 'VERAO10');
    await t.user.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() => expect(sb.de('rpc:previa_cupom_clinica')).toHaveLength(1));
    expect(arg(sb.de('rpc:previa_cupom_clinica')[0], 'rpc')).toEqual({ p_clinica: 'c1', p_codigo: 'VERAO10', p_servico: 's1' });
  });

  it('quando não vale, mostra o motivo no campo', async () => {
    previa = { data: { ok: false, motivo: 'so_avulso' } };
    const t = abrir();
    await t.user.click(screen.getByRole('button', { name: 'Tenho um cupom' }));
    await t.user.type(screen.getByLabelText('Código do cupom'), 'AVULSO1');
    await t.user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(await screen.findByText('Este cupom não vale para pacotes.')).toBeInTheDocument();
    expect(onMudou).not.toHaveBeenCalled();
  });

  it('código curto nem vai ao banco', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('button', { name: 'Tenho um cupom' }));
    await t.user.type(screen.getByLabelText('Código do cupom'), 'AB');
    await t.user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(await screen.findByText('O código vai de 3 a 20 letras ou números.')).toBeInTheDocument();
    expect(sb.de('rpc:previa_cupom_clinica')).toHaveLength(0);
  });

  it('tirar volta ao botão e avisa a tela, sem ir ao banco', async () => {
    const t = abrir(undefined, 'VERAO10');
    await t.user.click(await screen.findByRole('button', { name: 'Tirar cupom' }));
    expect(await screen.findByRole('button', { name: 'Tenho um cupom' })).toBeInTheDocument();
    expect(onMudou).toHaveBeenLastCalledWith(null);
    expect(sb.de('rpc:previa_cupom_clinica')).toHaveLength(1);
  });

  it('código do link confere sozinho, uma vez', async () => {
    abrir({ servicoId: 's1' }, 'verao10');
    expect(await screen.findByText('Cupom VERAO10')).toBeInTheDocument();
    expect(sb.de('rpc:previa_cupom_clinica')).toHaveLength(1);
  });
});
