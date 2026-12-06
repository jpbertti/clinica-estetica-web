import type { ReactNode } from 'react';
import { Lock, Stethoscope, User } from 'lucide-react';
import type { SectionDef } from '../schema/types';

interface Props {
  section: SectionDef;
  /** Mostra o cadeado "só leitura" (quando a pessoa pode editar outras seções, mas não esta). */
  locked?: boolean;
  children: ReactNode;
}

/** Uma seção da ficha: quem preenche como sobretítulo, título em Playfair e as perguntas. */
export function SectionCard({ section, locked, children }: Props) {
  const isCliente = section.audience === 'cliente';
  return (
    <section className="rounded-2xl bg-bg-card p-4 shadow-card sm:p-6">
      <div className="mb-4 flex items-start justify-between gap-3 border-b border-divider pb-3">
        <div className="min-w-0">
          <p className="eyebrow-sm inline-flex items-center gap-1">
            {isCliente ? <User className="h-4 w-4" /> : <Stethoscope className="h-4 w-4" />}
            {isCliente ? 'Cliente preenche' : 'Profissional preenche'}
          </p>
          <h3 className="font-display text-xl font-bold leading-snug text-primary">{section.title}</h3>
        </div>
        {locked && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-bg px-3 py-1 text-xs font-semibold text-ink-muted">
            <Lock className="h-3 w-3" />
            Só leitura
          </span>
        )}
      </div>
      {children}
    </section>
  );
}
