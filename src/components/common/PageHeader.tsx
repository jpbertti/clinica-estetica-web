import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { BackButton } from './BackButton';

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
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  back?: boolean | string | (() => void);
  className?: string;
}) {
  return (
    <header className={cn('mb-6 border-b border-divider/60 pb-4', className)}>
      {/* O bloco do título pede ~256px: no celular, ações largas (botões) descem para a linha de baixo;
          ações de ícone (40px) continuam ao lado. */}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-3">
        <div className="flex min-w-0 grow basis-64 items-start gap-2">
          {back && (
            <BackButton
              className={eyebrow ? 'mt-5' : '-mt-1'}
              to={typeof back === 'string' ? back : undefined}
              onClick={typeof back === 'function' ? back : undefined}
            />
          )}
          <div className="min-w-0">
            {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
            <h1 className="font-display text-2xl font-bold leading-tight text-primary md:text-3xl">{title}</h1>
            {subtitle && <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-3 self-center">{actions}</div>}
      </div>
    </header>
  );
}
