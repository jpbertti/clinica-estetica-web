// Cancelamento pela equipe (T-37, T-38): mostra de quem é o horário, avisa que
// a cliente recebe uma notificação e, com valor já pago, pergunta se devolve.
import { useState } from 'react';
import { CalendarX } from 'lucide-react';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { capitalizar, horaMin, moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import type { AppointmentModel } from '@/types/models';
import { jaPago } from './confirmacoes';

export function CancelarAtendimentoDialog({
  appointment,
  onClose,
  onConfirm,
}: {
  appointment: AppointmentModel;
  onClose: () => void;
  /** Quem chama grava e mostra o erro. */
  onConfirm: (devolver: boolean) => Promise<void>;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [devolver, setDevolver] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const pago = jaPago(appointment);
  const quando = new Date(appointment.dataHora);
  const dia = capitalizar(
    new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short' }).format(quando).replace(/\./g, ''),
  );

  const cancelar = async () => {
    setSalvando(true);
    try {
      await onConfirm(pago > 0 && devolver);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal open onClose={salvando ? () => {} : onClose} size="sm" ariaLabel={t('agenda.cancelarTitulo')}>
      <div className="flex flex-col items-center pt-2 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-status-error-light text-status-error" aria-hidden>
          <CalendarX className="h-6 w-6" />
        </span>
        <h2 className="mt-4 font-display text-xl font-bold text-primary">{t('agenda.cancelarTitulo')}</h2>
        <p className="mt-2 text-sm font-semibold text-ink">{appointment.clienteNome ?? t('comum.cliente')}</p>
        <p className="text-sm text-ink-muted">
          {appointment.servicoNome ?? t('comum.servico')} · <span className="num">{dia} · {horaMin(quando)}</span>
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">{t('agenda.cancelarAviso')}</p>
      </div>

      {pago > 0 && (
        <div className="mt-4">
          <p className="text-sm font-semibold text-ink">{t('agenda.cancelarJaPago', { valor: moeda(pago) })}</p>
          <ul role="radiogroup" aria-label={t('agenda.cancelarJaPago', { valor: moeda(pago) })} className="mt-2 divide-y divide-divider overflow-hidden rounded-xl border border-divider">
            {[true, false].map((opcao) => {
              const sel = devolver === opcao;
              return (
                <li key={String(opcao)}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={sel}
                    disabled={salvando}
                    onClick={() => setDevolver(opcao)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-bg"
                  >
                    <span
                      className={cn('mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2', sel ? 'border-primary' : 'border-ink-muted/50')}
                      aria-hidden
                    >
                      {sel && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
                    </span>
                    <span className="min-w-0">
                      <span className={cn('block text-sm', sel ? 'font-semibold text-primary' : 'text-ink')}>
                        {t(opcao ? 'agenda.cancelarDevolver' : 'agenda.cancelarNaoDevolver')}
                      </span>
                      <span className="block text-xs text-ink-muted">
                        {t(opcao ? 'agenda.cancelarDevolverApoio' : 'agenda.cancelarNaoDevolverApoio')}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="mt-6 grid grid-cols-2 gap-3">
        <Button variant="cancel" onClick={onClose} disabled={salvando}>
          {t('comum.voltar')}
        </Button>
        <Button variant="danger" onClick={cancelar} loading={salvando}>
          {t('agenda.cancelarConfirmar')}
        </Button>
      </div>
    </Modal>
  );
}
