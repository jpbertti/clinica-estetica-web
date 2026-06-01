import type { ReactNode } from 'react';
import { Lock, User, Stethoscope } from 'lucide-react';
import type { SectionDef } from '../schema/types';
import { Card } from '@/components/ui/Card';

interface Props {
  section: SectionDef;
  /** A seção está em modo leitura (papel atual não pode editá-la)? */
  locked?: boolean;
  children: ReactNode;
}

export function SectionCard({ section, locked, children }: Props) {
  const isCliente = section.audience === 'cliente';
  return (
    <Card className="mb-4">
      <div className="mb-4 flex items-center justify-between gap-2 border-b border-divider pb-3">
        <h3 className="font-display text-lg text-primary">{section.title}</h3>
        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-ink-muted">
          {locked && <Lock className="h-3 w-3" />}
          {isCliente ? <User className="h-3 w-3" /> : <Stethoscope className="h-3 w-3" />}
          {isCliente ? 'Auto-relato' : 'Avaliação profissional'}
        </span>
      </div>
      {children}
    </Card>
  );
}
