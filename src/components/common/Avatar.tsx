import { useState } from 'react';
import { cn } from '@/lib/cn';

/**
 * Foto da pessoa. Sem foto (ou se ela não carregar), mostra a inicial do nome:
 * nunca uma imagem de banco ou de outro site no lugar de alguém da clínica.
 * `size` em px; sem `size`, o tamanho vem do `className`.
 */
const LIGACOES = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);

/**
 * Iniciais do nome: a primeira letra de cada um dos dois primeiros nomes
 * ("João Pedro" → "JP"), sem as ligações ("Maria da Silva" → "MS"). Um nome só,
 * uma letra.
 */
export function iniciais(nome?: string | null): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter((p) => p && !LIGACOES.has(p.toLowerCase()));
  return partes.slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('');
}

export function Avatar({
  src,
  name,
  size = 40,
  className,
  duasLetras = false,
}: {
  src?: string | null;
  name?: string | null;
  size?: number | null;
  className?: string;
  /** Mostra as duas iniciais (topo do app) em vez de só a primeira letra. */
  duasLetras?: boolean;
}) {
  const [falhou, setFalhou] = useState(false);
  const style = size ? { width: size, height: size } : undefined;

  if (!src || falhou) {
    const inicial = duasLetras ? iniciais(name) : (name ?? '').trim().charAt(0).toUpperCase();
    return (
      <span
        role="img"
        aria-label={name ?? 'Avatar'}
        className={cn(
          'inline-flex shrink-0 select-none items-center justify-center rounded-full bg-primary-50 font-semibold text-primary',
          className,
        )}
        style={{ ...style, fontSize: size ? Math.round(size * (duasLetras && inicial.length > 1 ? 0.36 : 0.4)) : undefined }}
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
