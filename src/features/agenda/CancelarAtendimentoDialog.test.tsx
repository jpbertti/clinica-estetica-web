// T-37 e T-38: cancelar pela equipe pergunta antes e, com valor pago, se devolve.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AppointmentModel } from '@/types/models';
import { CancelarAtendimentoDialog } from './CancelarAtendimentoDialog';
import { jaPago, temDevolucaoPendente } from './confirmacoes';

const APPT = {
  id: 'ag1', clienteId: 'c1', clienteNome: 'Maria Lima', servicoNome: 'Peeling', dataHora: '2027-01-10T15:00:00Z',
  status: 'confirmado', valorTotal: 200, pago: false,
} as unknown as AppointmentModel;

const montar = (appt: Partial<AppointmentModel> = {}) => {
  const onConfirm = vi.fn().mockResolvedValue(undefined);
  render(<CancelarAtendimentoDialog appointment={{ ...APPT, ...appt }} onClose={vi.fn()} onConfirm={onConfirm} />);
  return { onConfirm, user: userEvent.setup() };
};

describe('cancelar atendimento', () => {
  it('sem pagamento: mostra de quem é e não fala em devolução', async () => {
    const { onConfirm, user } = montar();
    expect(screen.getByText('Maria Lima')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Cancelar atendimento' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(false));
  });

  it('pago: vem marcado para devolver, e dá para escolher não devolver', async () => {
    const { onConfirm, user } = montar({ pago: true });
    expect(screen.getByText(/já pagou R\$\s200,00/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Devolver para a cliente/ })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: /Não devolver/ }));
    await user.click(screen.getByRole('button', { name: 'Cancelar atendimento' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(false));
  });
});

describe('quanto foi pago e o que falta devolver', () => {
  it('sinal conta; sessão de pacote não tem pagamento próprio', () => {
    expect(jaPago({ ...APPT, pago: false, valorPago: 60 })).toBe(60);
    expect(jaPago({ ...APPT, pago: true })).toBe(200);
    expect(jaPago({ ...APPT, pago: true, pacoteContratadoId: 'p1' })).toBe(0);
  });

  it('só o cancelado com pendência pede a devolução', () => {
    expect(temDevolucaoPendente({ ...APPT, status: 'cancelado', reembolsoPendente: true })).toBe(true);
    expect(temDevolucaoPendente({ ...APPT, status: 'confirmado', reembolsoPendente: true })).toBe(false);
    expect(temDevolucaoPendente({ ...APPT, status: 'cancelado', reembolsoPendente: true, pacoteContratadoId: 'p1' })).toBe(false);
  });
});
