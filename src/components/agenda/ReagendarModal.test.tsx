// 6.5: o reagendar abre no próximo dia com vaga quando o dia sugerido está fechado,
// e agrupa os horários por período.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { professionalsRepo } from '@/repositories/professionals';
import { ReagendarModal } from './ReagendarModal';
import { AdminRescheduleModal } from './AdminRescheduleModal';

const aberto = { hora_inicio: '09:00', hora_fim: '18:00', fechado: false };

/** Próximo domingo, pelo menos 2 dias à frente (para não cair em hoje). */
function proximoDomingo() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 2);
  while (d.getDay() !== 0) d.setDate(d.getDate() + 1);
  return d;
}

const APPT = {
  id: 'a1', clienteId: 'u1', profissionalId: 'p1', servicoId: 's1', clinicaId: 'c1',
  dataHora: new Date(Date.now() + 5 * 86_400_000).toISOString(), status: 'confirmado', servicoDuracao: 60,
} as never;

beforeEach(() => {
  vi.restoreAllMocks();
  const P = professionalsRepo as any;
  vi.spyOn(P, 'getClinicHours').mockResolvedValue({ 0: { fechado: true }, 1: aberto, 2: aberto, 3: aberto, 4: aberto, 5: aberto, 6: aberto });
  vi.spyOn(P, 'getMonthlyBlocks').mockResolvedValue([]);
  vi.spyOn(P, 'isDateBlocked').mockResolvedValue(false);
  vi.spyOn(P, 'getProfessionalBlocksAndLunch').mockResolvedValue({ work: null, blocks: [], lunch: { hora_inicio: '12:00', hora_fim: '13:00' } });
  vi.spyOn(P, 'getOccupiedTimes').mockResolvedValue([]);
});

describe('reagendar', () => {
  it('dia sugerido fechado (domingo): abre na segunda', async () => {
    const domingo = proximoDomingo();
    render(<ReagendarModal appointment={APPT} title="Novo horário" subtitle="" initialDate={domingo} onClose={() => {}} onConfirm={async () => {}} />);
    await waitFor(() => {
      const sel = screen.getAllByRole('button', { pressed: true }).find((b) => /segunda/i.test(b.textContent ?? ''));
      expect(sel).toBeTruthy();
    });
    expect(await screen.findByText('Manhã')).toBeInTheDocument();
    expect(screen.getByText('Tarde')).toBeInTheDocument();
  });

  it('escolher horário e revisar chama onConfirm com a nova data', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const segunda = proximoDomingo();
    segunda.setDate(segunda.getDate() + 1);
    render(<ReagendarModal appointment={APPT} title="Novo horário" subtitle="" initialDate={segunda} onClose={() => {}} onConfirm={onConfirm} />);
    await user.click(await screen.findByRole('button', { name: '14:00' }));
    await user.click(screen.getByRole('button', { name: 'Revisar alteração' }));
    await user.click(await screen.findByRole('button', { name: 'Confirmar troca' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalled());
    const nova: Date = onConfirm.mock.calls[0][0];
    expect(nova.getDay()).toBe(1);
    expect(nova.getHours()).toBe(14);
  });
  // T-39: remarcar um cancelado o deixava confirmado sem avisar.
  it('cancelado: avisa que volta a valer e o botão diz o que faz', async () => {
    const user = userEvent.setup();
    const segunda = proximoDomingo();
    segunda.setDate(segunda.getDate() + 1);
    const appt = { ...(APPT as object), dataHora: segunda.toISOString(), status: 'cancelado', reembolsoPendente: true } as never;
    render(<AdminRescheduleModal appointment={appt} actorId="adm" onClose={() => {}} />);
    expect(screen.getByRole('note')).toHaveTextContent('volta a valer como confirmado');
    expect(screen.getByRole('note')).toHaveTextContent('não há mais o que devolver');
    await user.click(await screen.findByRole('button', { name: '14:00' }));
    await user.click(screen.getByRole('button', { name: 'Revisar alteração' }));
    expect(await screen.findByRole('button', { name: 'Remarcar e reativar' })).toBeInTheDocument();
    expect(screen.getByRole('note')).toBeInTheDocument();
  });

  it('o horário atual do atendimento aparece, mas não dá para escolher', async () => {
    const segunda = proximoDomingo();
    segunda.setDate(segunda.getDate() + 1);
    const marcado = new Date(segunda);
    marcado.setHours(10, 0, 0, 0);
    const appt = { ...(APPT as object), dataHora: marcado.toISOString() } as never;
    render(<ReagendarModal appointment={appt} title="Novo horário" subtitle="" initialDate={segunda} onClose={() => {}} onConfirm={async () => {}} />);
    const atual = await screen.findByRole('button', { name: '10:00, horário atual do atendimento' });
    expect(atual).toBeDisabled();
    expect(screen.getByRole('button', { name: '10:30' })).toBeEnabled();
  });

  it('só a agenda de quem atende e a da cliente tiram horários; o próprio atendimento não (T-23)', async () => {
    const segunda = proximoDomingo();
    segunda.setDate(segunda.getDate() + 1);
    const as = (h: number) => new Date(new Date(segunda).setHours(h, 0, 0, 0));
    const consulta = vi.spyOn(professionalsRepo, 'getOccupiedTimes').mockResolvedValue([
      { dateTime: as(10), duration: 60 },
      { dateTime: as(15), duration: 60 },
    ]);
    const appt = { ...(APPT as object), dataHora: as(10).toISOString() } as never;
    render(<ReagendarModal appointment={appt} title="Novo horário" subtitle="" initialDate={segunda} onClose={() => {}} onConfirm={async () => {}} />);
    expect(await screen.findByRole('button', { name: '10:30' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: '15:00' })).toBeNull();
    expect(consulta).toHaveBeenCalledWith(expect.objectContaining({ profId: 'p1', clientId: 'u1', excludeId: 'a1' }));
  });
});
