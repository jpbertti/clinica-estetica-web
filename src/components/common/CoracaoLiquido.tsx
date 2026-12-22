import { useId } from 'react';
import { cn } from '@/lib/cn';

/** Mesmo desenho do coração do lucide (viewBox 24×24). */
const CORACAO =
  'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z';

/**
 * Coração de favoritar que enche de líquido de baixo para cima quando `cheio`
 * vira verdadeiro, e esvazia (de cima para baixo) quando volta a falso.
 * A cor é a do texto (currentColor), como no ícone do lucide. Anima sempre, mesmo
 * com "reduzir movimento" (a classe `coracao-liquido` fica de fora da regra do index.css).
 */
export function CoracaoLiquido({ cheio, className }: { cheio: boolean; className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 24 24" className={cn('coracao-liquido', className)} aria-hidden>
      <defs>
        <clipPath id={id}>
          <path d={CORACAO} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        {/* Nível do líquido: 0 = cheio (onda acima do topo), 22 = vazio (abaixo da ponta). */}
        <g className="coracao-liquido-nivel" style={{ transform: `translateY(${cheio ? 0 : 22}px)` }}>
          <path
            className="coracao-liquido-onda"
            d="M0 1.5q3-1.5 6 0t6 0t6 0t6 0t6 0t6 0V26H0Z"
            fill="currentColor"
          />
        </g>
      </g>
      <path
        d={CORACAO}
        fill="none"
        stroke="currentColor"
        className="[stroke-width:2]"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
