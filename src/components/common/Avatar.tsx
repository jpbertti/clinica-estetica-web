import { useState } from 'react';
import { cn } from '@/lib/cn';

/**
 * Foto da pessoa. Sem foto (ou se ela não carregar), mostra a inicial do nome:
 * nunca uma imagem de banco ou de outro site no lugar de alguém da clínica.
 * `size` em px; sem `size`, o tamanho vem do `className`.
 */
export function Avatar({
  src,
  name,
  size = 40,
  className,
}: {
  src?: string | null;
  name?: string | null;
  size?: number | null;
  className?: string;
}) {
  const [falhou, setFalhou] = useState(false);
  const style = size ? { width: size, height: size } : undefined;

  if (!src || falhou) {
    const inicial = (name ?? '').trim().charAt(0).toUpperCase();
    return (
      <span
        role="img"
        aria-label={name ?? 'Avatar'}
        className={cn(
          'inline-flex shrink-0 select-none items-center justify-center rounded-full bg-primary-50 font-semibold text-primary',
          className,
        )}
        style={{ ...style, fontSize: size ? Math.round(size * 0.4) : undefined }}
      >
        {inicial || '·'}
      </span>
    );
  }

  return (
    <img loading="lazy" decoding="async"
      src={src}
      alt={name ?? 'Avatar'}
      className={cn('rounded-full object-cover', className)}
      style={style}
      onError={() => setFalhou(true)}
    />
  );
}
