import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { Ornament } from './Ornament';

/**
 * Tela de resultado (DESIGN.md › Tela de resultado): o fim de um fluxo
 * (agendou, cancelou, avaliou). Um ícone, um título, uma frase, o resumo
 * opcional e as ações. Sem cabeçalho com título: só o botão de fechar.
 * - `tone="success"`: ação concluída (verde, check branco).
 * - `tone="neutral"`: ação de encerramento, como cancelar (dourado suave).
 */
export function ResultScreen({
  tone = 'success',
  icon,
  title,
  badge,
  description,
  children,
  primary,
  secondary,
  onClose,
}: {
  tone?: 'success' | 'neutral';
  icon?: ReactNode;
  title: ReactNode;
  badge?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  primary: ReactNode;
  secondary?: ReactNode;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-80px)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter flex justify-end pt-4">
        <button type="button" onClick={onClose} className="icon-btn press -mr-2 text-primary" aria-label={t('common.fechar')}>
          <X className="h-6 w-6" />
        </button>
      </div>

      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-10">
        <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
          <div
            aria-hidden
            className={cn(
              'anim-pop flex h-20 w-20 items-center justify-center rounded-full [&>svg]:h-10 [&>svg]:w-10',
              tone === 'success' ? 'bg-primary text-white shadow-elev' : 'bg-accent/10 text-accent',
            )}
          >
            {icon ?? <Check className="[--icon-stroke:2.5]" />}
          </div>
          <h1 className="anim-fade mt-6 font-display text-3xl font-bold leading-tight text-primary">{title}</h1>
          {badge && <div className="anim-fade mt-3">{badge}</div>}
          {description && <p className="anim-fade mt-3 text-base leading-relaxed text-ink-muted">{description}</p>}
          {children && <div className="anim-fade mt-8 w-full text-left">{children}</div>}
          <Ornament className="anim-fade mt-10" />
        </div>

        <div className="space-y-3">
          {primary}
          {secondary}
        </div>
      </div>
    </div>
  );
}
