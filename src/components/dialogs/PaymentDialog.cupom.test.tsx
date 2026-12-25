// Cupom da clínica no caixa (12.8): "Aplicar" só confere; ao confirmar, o
// código vai no mesmo pedido do pagamento, e o banco grava os dois ou nenhum
// (T-36). Se falha, a janela continua aberta com o cupom. Cupom já gravado pela cliente: os valores dele,
// sem o desconto manual.
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

import toast from 'react-hot-toast';
import type { AppointmentModel } from '@/types/models';
import { PaymentDialog, type PaymentResult } from './PaymentDialog';

const AG = {
  id: 'ag1',
  clinicaId: 'c1',
  clienteId: 'cli1',
  servicoId: 's1',
  servicoNome: 'Peeling',
  valorTotal: 99.9,
  pago: false,
  valorPago: 0,
} as unknown as AppointmentModel;
const RES = { ok: true, codigo: 'VERAO15', tipo: 'percentual', valor: 15, valor_original: 99.9, desconto: 14.99, total: 84.91 };
let noAgendamento: unknown;
let onConfirm: ReturnType<typeof vi.fn<(r: PaymentResult) => Promise<void>>>;

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  noAgendamento = null;
  onConfirm = vi.fn<(r: PaymentResult) => Promise<void>>().mockResolvedValue(undefined);
  sb.responder((c) => {
    if (c.alvo === 'cupons_clinica_usos') return { data: noAgendamento };
    if (c.alvo === 'rpc:validar_cupom_clinica') return { data: RES };
    if (c.alvo === 'rpc:aplicar_cupom_clinica') return { data: RES };
    if (c.alvo === 'rpc:remover_cupom_clinica') return { data: null };
    return { data: [] };
  });
});

const abrir = (ag: AppointmentModel = AG) =>
  abrirTela(<PaymentDialog open appointment={ag} descontoMaximoPercentual={10} onClose={() => {}} onConfirm={onConfirm} />);

describe('cupom no caixa', () => {
  it('confere e manda o código com os valores do cupom (mesmo acima do desconto máximo)', async () => {
    const t = abrir();
    await t.user.type(await screen.findByLabelText('Cupom da clínica'), 'verao15');
    await t.user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(await screen.findByText('O cupom é gravado ao confirmar o pagamento.')).toBeInTheDocument();
    expect(sb.de('rpc:aplicar_cupom_clinica')).toHaveLength(0);
    // O desconto manual some com o cupom.
    expect(screen.queryByLabelText('Desconto')).not.toBeInTheDocument();

    await t.user.click(screen.getByRole('button', { name: 'Confirmar pagamento' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(sb.de('rpc:aplicar_cupom_clinica')).toHaveLength(0);
    expect(onConfirm.mock.calls[0][0]).toMatchObject({
      valor_original: 99.9,
      desconto_valor: 14.99,
      desconto_tipo: 'percentual',
      desconto_motivo: 'Cupom VERAO15',
      valor_total: 84.91,
      cupom_codigo: 'VERAO15',
    });
  });

  it('se o pagamento falha, a janela fica aberta com o cupom e nada foi gasto', async () => {
    onConfirm.mockRejectedValue(new Error('falhou'));
    const t = abrir();
    await t.user.type(await screen.findByLabelText('Cupom da clínica'), 'VERAO15');
    await t.user.click(screen.getByRole('button', { name: 'Aplicar' }));
    await screen.findByText('O cupom é gravado ao confirmar o pagamento.');
    await t.user.click(screen.getByRole('button', { name: 'Confirmar pagamento' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(sb.de('rpc:aplicar_cupom_clinica')).toHaveLength(0);
    expect(screen.getByText('Cupom VERAO15')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar pagamento' })).toBeEnabled();
  });

  it('cupom que a cliente já usou: vai com os valores dele, sem pedir motivo', async () => {
    noAgendamento = { codigo: 'VERAO15', valor_original: 99.9, desconto: 14.99 };
    const t = abrir({ ...AG, valorTotal: 84.91, valorOriginal: 99.9, descontoValor: 14.99, descontoTipo: 'percentual', descontoMotivo: 'Cupom VERAO15' } as AppointmentModel);
    expect(await screen.findByText('Cupom VERAO15')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Confirmar pagamento' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(sb.de('rpc:aplicar_cupom_clinica')).toHaveLength(0);
    expect(onConfirm.mock.calls[0][0]).toMatchObject({ valor_original: 99.9, desconto_valor: 14.99, valor_total: 84.91, cupom_codigo: null });
  });

  it('sessão de pacote (valor do pacote) não mostra o cupom', async () => {
    abrirTela(<PaymentDialog open appointment={AG} descontoMaximoPercentual={100} valorOverride={500} onClose={() => {}} onConfirm={onConfirm} />);
    await screen.findByText('Total a pagar');
    expect(screen.queryByLabelText('Cupom da clínica')).not.toBeInTheDocument();
  });
});
