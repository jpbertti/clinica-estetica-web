// Receber na clínica o restante do pacote com sinal pago online (orçamento,
// 11.2 PR C2): o diálogo mostra o que falta, mas o valor_total que volta é o
// preço cheio (o banco lança no caixa só o que ainda não entrou).
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

import type { AppointmentModel } from '@/types/models';
import { PaymentDialog, type PaymentResult } from './PaymentDialog';

const PACOTE = { servicoNome: 'Plano de tratamento', valorTotal: 1000, valorOriginal: 1000 } as unknown as AppointmentModel;
let onConfirm: ReturnType<typeof vi.fn<(r: PaymentResult) => void>>;
beforeEach(() => {
  onConfirm = vi.fn<(r: PaymentResult) => void>();
});

const abrir = (jaPagoOnline?: number) =>
  abrirTela(
    <PaymentDialog
      open
      appointment={PACOTE}
      descontoMaximoPercentual={100}
      valorOverride={1000}
      jaPagoOnline={jaPagoOnline}
      onClose={() => {}}
      onConfirm={onConfirm}
    />,
  );

describe('receber o pacote com sinal pago online', () => {
  it('mostra o sinal pago e cobra só o restante, mas manda o preço cheio', async () => {
    const t = abrir(300);
    expect(screen.getByText(/Sinal já pago online: R\$ 300,00/)).toBeInTheDocument();
    expect(screen.getByText('A receber agora')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Confirmar pagamento' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onConfirm.mock.calls[0][0]).toMatchObject({ valor_total: 1000, valor_original: 1000 });
  });

  it('sem nada pago online: cobra o valor todo, como antes', () => {
    abrir();
    expect(screen.queryByText(/Sinal já pago online/)).not.toBeInTheDocument();
    expect(screen.getByText('Total a pagar')).toBeInTheDocument();
  });
});
