import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

type Tone = 'success' | 'warning' | 'error' | 'info' | 'neutral';

interface Props extends HTMLAttributes<HTMLSpanElement> {
  tone?: Tone;
}

const TONE: Record<Tone, string> = {
  success: 'bg-status-success-light text-status-success',
  warning: 'bg-status-warning-light text-status-warning',
  error: 'bg-status-error-light text-status-error',
  info: 'bg-status-info-light text-status-info',
  neutral: 'bg-divider/40 text-ink',
};

export function Badge({ tone = 'neutral', className, ...rest }: Props) {
  return <span className={cn('badge', TONE[tone], className)} {...rest} />;
}
