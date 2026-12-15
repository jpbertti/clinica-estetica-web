import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { BackButton } from './BackButton';
import { FitText } from './FitText';

/** Escala dos títulos de tela com `fit`, do maior para o menor. */
const TITLE_STEPS = ['text-3xl', 'text-2xl', 'text-xl', 'text-lg', 'text-base'];

/**
 * Cabeçalho único de tela (DESIGN.md › Cabeçalho).
 * [← voltar] Título            [ações]
 *            subtítulo
 * ───────────────────────────────────── (fio)
 *
 * `back`: true volta uma página; uma string vai para a rota; uma função é chamada.
 */
export function PageHeader({
  title,
  subtitle,
  eyebrow,
  actions,
  back,
  fit,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  back?: boolean | string | (() => void);
  /** Título sempre em uma linha: a fonte desce na escala (3xl → base) até caber na tela. */
  fit?: boolean;
  className?: string;
}) {
  return (
    <header className={cn('mb-6 border-b border-divider/60 pb-4', className)}>
      {/* O bloco do título pede ~208px: no celular (390px), até dois botões de ícone cabem ao
          lado dele; botões com texto descem para a linha de baixo, à direita. */}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-3">
        <div className="flex min-w-0 grow basis-52 items-start gap-2">
          {back && (
            <BackButton
              className={eyebrow ? 'mt-5' : '-mt-1'}
              to={typeof back === 'string' ? back : undefined}
              onClick={typeof back === 'function' ? back : undefined}
            />
          )}
          <div className="min-w-0 flex-1">
            {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
            {fit ? (
              <FitText as="h1" steps={TITLE_STEPS} className="font-display font-bold leading-tight text-primary">
                {title}
              </FitText>
            ) : (
              <h1 className="font-display text-2xl font-bold leading-tight text-primary md:text-3xl">{title}</h1>
            )}
            {subtitle && <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>}
          </div>
        </div>
        {/* Sempre à direita, também quando descem para a linha de baixo. */}
        {actions && <div className="ml-auto flex flex-wrap items-center justify-end gap-3 self-center">{actions}</div>}
      </div>
    </header>
  );
}
