import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { CLASSES_TOM, type TomStatus } from '@/utils/statusAgendamento';

type Tone = TomStatus;

interface Props extends HTMLAttributes<HTMLSpanElement> {
  tone?: Tone;
}

export function Badge({ tone = 'neutral', className, ...rest }: Props) {
  return <span className={cn('badge', CLASSES_TOM[tone], className)} {...rest} />;
}
