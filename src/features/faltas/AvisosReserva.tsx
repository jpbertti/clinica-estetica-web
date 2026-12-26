// Política de faltas (13.2) nas telas da cliente: a política em frases curtas,
// o aviso do sinal exigido e o aviso de reserva bloqueada.
import { useEffect, useState } from 'react';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { useT } from '@/i18n';
import { cn } from '@/lib/cn';
import { horaMin, moeda } from '@/utils/format';
import { linkWhatsApp } from '@/utils/links';
import { captureError } from '@/lib/monitoring';
import { faltasRepo } from '@/repositories/faltas';
import type { PoliticaFaltas } from './faltas';
import { linhasPolitica, temPolitica, type LinhaPolitica, type PreviaCancelamento } from './cliente';

function textoDaLinha(l: LinhaPolitica, t: ReturnType<typeof useT>): string {
  if (l.chave === 'faltas.cliente.linhaTaxaFixa') return t(l.chave, { h: l.params.h, valor: moeda(l.params.valor) });
  return t(l.chave, l.params);
}

/** A política em frases curtas; some quando a clínica não ligou nada. */
export function PoliticaFaltasLinhas({
  politica,
  prazoHoras,
  className,
}: {
  politica: PoliticaFaltas;
  prazoHoras: number;
  className?: string;
}) {
  const t = useT();
  const linhas = linhasPolitica(politica, prazoHoras);
  if (!linhas.length) return null;
  return (
    <ul className={cn('space-y-1 text-sm text-ink-muted', className)}>
      {linhas.map((l) => (
        <li key={l.chave}>{textoDaLinha(l, t)}</li>
      ))}
    </ul>
  );
}

/** A reserva pede sinal por causa das faltas: por que e até quando pagar. */
export function AvisoSinalExigido({ pct, ate, className }: { pct: number; ate?: string | null; className?: string }) {
  const t = useT();
  return (
    <div role="note" className={cn('rounded-2xl bg-accent/10 p-4', className)}>
      <p className="font-semibold text-ink">{t('faltas.cliente.sinalTitulo')}</p>
      <p className="mt-1 text-sm text-ink-muted">{t('faltas.cliente.sinalApoio', { pct })}</p>
      {ate && <p className="num mt-1 text-sm font-semibold text-ink">{t('faltas.cliente.sinalAte', { hora: horaMin(new Date(ate)) })}</p>}
    </div>
  );
}

/** Reserva pelo app bloqueada: a cliente chama a clínica pelo WhatsApp. */
export function ReservaBloqueadaModal({
  open,
  onClose,
  whatsapp,
}: {
  open: boolean;
  onClose: () => void;
  whatsapp: string | null | undefined;
}) {
  const t = useT();
  const link = linkWhatsApp(whatsapp);
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={t('faltas.cliente.bloqueadaTitulo')}
      footer={
        <div className="flex w-full flex-col gap-2">
          {link && (
            <Button
              className="w-full"
              leftIcon={<WhatsAppIcon />}
              onClick={() => window.open(link, '_blank', 'noopener,noreferrer')}
            >
              {t('faltas.cliente.chamarWhatsapp')}
            </Button>
          )}
          <Button variant="cancel" className="w-full" onClick={onClose}>
            {t('comum.fechar')}
          </Button>
        </div>
      }
    >
      <p className="text-sm text-ink-muted">{t('faltas.cliente.bloqueadaApoio')}</p>
    </Modal>
  );
}

/** Cancelar fora do prazo: a taxa e de onde ela sai, antes de a cliente confirmar. */
export function ResumoTaxaCancelamento({ previa, className }: { previa: PreviaCancelamento; className?: string }) {
  const t = useT();
  return (
    <div role="note" className={cn('rounded-2xl bg-status-error-light p-4', className)}>
      <p className="font-semibold text-ink">{t('faltas.cliente.taxaTitulo', { valor: moeda(previa.taxa) })}</p>
      <p className="mt-1 text-sm text-ink-muted">{t('faltas.cliente.taxaApoio', { h: previa.prazoHoras })}</p>
      <ul className="mt-2 space-y-1 text-sm text-ink">
        {previa.abatido > 0 && <li>{t('faltas.cliente.taxaAbatida', { valor: moeda(previa.abatido) })}</li>}
        {previa.devolver > 0 && <li>{t('faltas.cliente.taxaDevolver', { valor: moeda(previa.devolver) })}</li>}
        {previa.aPagar > 0 && <li>{t('faltas.cliente.taxaAPagar', { valor: moeda(previa.aPagar) })}</li>}
      </ul>
    </div>
  );
}

/** No prazo e já pago: quanto a clínica devolve, antes de a cliente decidir (T-38). */
export function AvisoDevolucao({ valor, className }: { valor: number; className?: string }) {
  const t = useT();
  return (
    <div role="note" className={cn('rounded-2xl bg-soft-green p-4 text-left', className)}>
      <p className="font-semibold text-primary">{t('cancelarAgendamento.devolverTitulo', { valor: moeda(valor) })}</p>
      <p className="mt-1 text-sm text-ink-muted">{t('cancelarAgendamento.devolverApoio')}</p>
    </div>
  );
}

/** Página da clínica (aba Detalhes): a política, quando a clínica ligou alguma regra. */
export function PoliticaFaltasDaClinica({
  clinicaId,
  prazoHoras,
  titulo,
}: {
  clinicaId: string | null | undefined;
  prazoHoras: number;
  titulo: React.ReactNode;
}) {
  const [politica, setPolitica] = useState<PoliticaFaltas | null>(null);
  useEffect(() => {
    if (!clinicaId) return;
    let vivo = true;
    faltasRepo
      .politica(clinicaId)
      .catch((e) => {
        captureError(e, { onde: 'faltas.politicaDaClinica' });
        return null;
      })
      .then((p) => vivo && setPolitica(p));
    return () => {
      vivo = false;
    };
  }, [clinicaId]);
  if (!politica || !temPolitica(politica)) return null;
  return (
    <section>
      {titulo}
      <PoliticaFaltasLinhas politica={politica} prazoHoras={prazoHoras} />
    </section>
  );
}
