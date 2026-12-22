import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

export type PassoReserva = 'horario' | 'pagamento' | 'confirmacao';

/**
 * Indicador de passo das telas de fluxo (DESIGN.md › Fluxo de reserva).
 * Traços finos, um por passo (o atual e os anteriores em verde), e a legenda
 * "Passo 2 de 3 · Pagamento". Fica acima do cabeçalho da tela.
 * Os passos vêm de `usePassosReserva` (o pagamento só entra quando a clínica cobra online).
 * `progresso` (0–1) enche só parte do traço atual (a escolha do horário tem três partes:
 * profissional, dia e horário); `legenda` troca o nome do passo na legenda.
 */
export function FlowSteps<P extends string = PassoReserva>({
  passos,
  atual,
  progresso = 1,
  legenda,
  className,
}: {
  /** Passos da reserva ou de outro fluxo (o cadastro da clínica usa conta · clinica · plano · revisao). */
  passos: readonly P[];
  atual: P;
  progresso?: number;
  legenda?: string;
  className?: string;
}) {
  const t = useT();
  const i = Math.max(0, passos.indexOf(atual));
  const parte = Math.min(Math.max(progresso, 0), 1);
  return (
    <div className={cn('mb-4', className)}>
      <div className="flex gap-1" aria-hidden>
        {passos.map((p, k) => (
          <span key={p} className="relative h-1 flex-1 overflow-hidden rounded-full bg-divider">
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-primary transition-[width] duration-base"
              style={{ width: k < i ? '100%' : k === i ? `${parte * 100}%` : '0%' }}
            />
          </span>
        ))}
      </div>
      <p className="mt-2 text-xs font-semibold text-ink-muted">
        {t('etapas.step', { n: i + 1, total: passos.length })} · {legenda ?? t(`etapas.${atual}`)}
      </p>
    </div>
  );
}
