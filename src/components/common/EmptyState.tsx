import { Inbox } from 'lucide-react';
import type { ReactNode } from 'react';

export function EmptyState({
  title = 'Nada por aqui ainda',
  description,
  icon,
  action,
}: {
  title?: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-divider bg-bg-card py-12 text-center">
      <div className="text-primary">{icon ?? <Inbox className="h-10 w-10" />}</div>
      <h4 className="font-display text-lg text-primary">{title}</h4>
      {description && <p className="max-w-md text-sm text-ink-muted">{description}</p>}
      {action}
    </div>
  );
}
