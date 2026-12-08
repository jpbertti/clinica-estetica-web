import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

export type PassoReserva = 'horario' | 'confirmacao' | 'pagamento';

/**
 * Indicador de passo das telas de fluxo (DESIGN.md › Fluxo de reserva).
 * Traços finos, um por passo (o atual e os anteriores em verde), e a legenda
 * "Passo 2 de 3 · Confirmação". Fica acima do cabeçalho da tela.
 * Os passos vêm de `usePassosReserva` (o pagamento só entra quando a clínica cobra online).
 */
export function FlowSteps<P extends string = PassoReserva>({
  passos,
  atual,
  className,
}: {
  /** Passos da reserva ou de outro fluxo (o cadastro da clínica usa conta · clinica · plano · revisao). */
  passos: readonly P[];
  atual: P;
  className?: string;
}) {
  const t = useT();
  const i = Math.max(0, passos.indexOf(atual));
  return (
    <div className={cn('mb-4', className)}>
      <div className="flex gap-1" aria-hidden>
        {passos.map((p, k) => (
          <span
            key={p}
            className={cn(
              'h-1 flex-1 rounded-full transition-colors duration-base',
              k <= i ? 'bg-primary' : 'bg-divider',
            )}
          />
        ))}
      </div>
      <p className="mt-2 text-xs font-semibold text-ink-muted">
        {t('etapas.step', { n: i + 1, total: passos.length })} · {t(`etapas.${atual}`)}
      </p>
    </div>
  );
}
