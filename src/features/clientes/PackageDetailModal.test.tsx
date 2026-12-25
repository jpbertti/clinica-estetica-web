// Detalhe do pacote na ficha da cliente: o admin cancela o pacote que não tem
// pagamento registrado (o servidor confere de novo).
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AppointmentModel, PacoteContratadoModel } from '@/types/models';
import { PackageDetailModal } from './ModaisCliente';

const PKG = {
  id: 'k1',
  clienteId: 'cli',
  pacoteTemplateId: 't1',
  dataContratacao: '2026-12-01',
  status: 'ativo',
  sessoesSaldo: 3,
  sessoesTotais: 3,
  sessoesRealizadas: 0,
  valorPago: 600,
  pago: false,
} as PacoteContratadoModel;

function abrir(pkg: Partial<PacoteContratadoModel> = {}, extra: { canReceive?: boolean; appts?: AppointmentModel[] } = {}) {
  const onCancel = vi.fn();
  render(
    <PackageDetailModal
      pkg={{ ...PKG, ...pkg }}
      appts={extra.appts ?? []}
      loading={false}
      canReceive={extra.canReceive ?? true}
      onReceivePayment={vi.fn()}
      onCancel={onCancel}
      onClose={vi.fn()}
    />,
  );
  return onCancel;
}

const botao = () => screen.queryByRole('button', { name: 'Cancelar pacote' });

describe('detalhe do pacote: cancelar pelo admin', () => {
  it('sem pagamento: o admin vê e usa o Cancelar pacote', async () => {
    const onCancel = abrir();
    await userEvent.click(botao()!);
    expect(onCancel).toHaveBeenCalledWith(expect.objectContaining({ id: 'k1' }));
  });

  it.each([
    ['pago', { pago: true }],
    ['pago online', { pagoOnline: true }],
    ['lançado no caixa', { caixaId: 'cx1' }],
    ['já cancelado', { status: 'cancelado' as const }],
  ])('%s: sem o botão', (_nome, pkg) => {
    abrir(pkg);
    expect(botao()).toBeNull();
  });

  it('sessão do pacote paga: sem o botão', () => {
    abrir({}, { appts: [{ id: 'a1', sessaoNumero: 1, status: 'confirmado', pago: true, dataHora: '2026-12-20T13:00:00Z' } as AppointmentModel] });
    expect(botao()).toBeNull();
  });

  it('quem não é admin: sem o botão', () => {
    abrir({}, { canReceive: false });
    expect(botao()).toBeNull();
  });
});

describe('devolução do pacote que a cliente cancelou (T-15)', () => {
  const abrirDevolucao = (pkg: Partial<PacoteContratadoModel>, canReceive = true) => {
    const onRefund = vi.fn();
    render(
      <PackageDetailModal
        pkg={{ ...PKG, status: 'cancelado', pago: true, ...pkg }}
        appts={[]}
        loading={false}
        canReceive={canReceive}
        onReceivePayment={vi.fn()}
        onRefund={onRefund}
        onClose={vi.fn()}
      />,
    );
    return onRefund;
  };
  const registrar = () => screen.queryByRole('button', { name: 'Registrar devolução' });

  it('pago na clínica: mostra a pendência e registra', async () => {
    const onRefund = abrirDevolucao({ reembolsoPendente: true });
    expect(screen.getByText('Devolução pendente')).toBeInTheDocument();
    await userEvent.click(registrar()!);
    expect(onRefund).toHaveBeenCalledWith(expect.objectContaining({ id: 'k1' }));
  });

  it('pago online: manda devolver pelo Asaas, sem botão', () => {
    abrirDevolucao({ reembolsoPendente: true, pagoOnline: true });
    expect(screen.getByText(/Devolva pelo Asaas/)).toBeInTheDocument();
    expect(registrar()).toBeNull();
  });

  it('só o sinal online: também é pelo Asaas, sem botão', () => {
    abrirDevolucao({ reembolsoPendente: true, pago: false, valorPagoOnline: 100 });
    expect(screen.getByText(/Devolva pelo Asaas/)).toBeInTheDocument();
    expect(registrar()).toBeNull();
  });

  it('parte online e parte na clínica: explica as duas e registra a do caixa', () => {
    abrirDevolucao({ reembolsoPendente: true, valorPagoOnline: 100 });
    expect(screen.getByText(/Devolva a parte online pelo Asaas/)).toBeInTheDocument();
    expect(registrar()).toBeInTheDocument();
  });

  it('já devolvido: mostra a data e nenhum botão', () => {
    abrirDevolucao({ reembolsadoEm: '2026-12-20T15:00:00Z' });
    expect(screen.getByText(/Valor devolvido em 20\/12\/2026/)).toBeInTheDocument();
    expect(registrar()).toBeNull();
  });
});
