import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

/** Degraus da escala de fonte (DESIGN.md), do maior para o menor. */
const STEPS = ['text-lg', 'text-base', 'text-sm', 'text-xs'];

/**
 * Texto em uma linha só que diminui de tamanho (dentro da escala) até caber na largura.
 * Usado no nome da clínica no cabeçalho do celular.
 */
export function FitText({
  children,
  className,
  steps = STEPS,
  as: Tag = 'div',
}: {
  children: React.ReactNode;
  className?: string;
  steps?: string[];
  /** Elemento renderizado: `h1` no título das telas, para o próprio h1 levar o tamanho. */
  as?: 'div' | 'h1';
}) {
  const ref = useRef<HTMLHeadingElement & HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  // Chave em texto: um array novo a cada render (steps={[...]}) não remede à toa.
  const chaveDegraus = steps.join(' ');

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const degraus = chaveDegraus.split(' ');
    // Mede cada degrau direto no elemento e fica com o maior que cabe.
    const fit = () => {
      let chosen = degraus.length - 1;
      for (let i = 0; i < degraus.length; i++) {
        el.classList.remove(...degraus);
        el.classList.add(degraus[i]);
        if (el.scrollWidth <= el.clientWidth) {
          chosen = i;
          break;
        }
      }
      el.classList.remove(...degraus);
      el.classList.add(degraus[chosen]);
      setStep(chosen);
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    let last = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth !== last) {
        last = el.clientWidth;
        fit();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [children, chaveDegraus]);

  return (
    <Tag
      ref={ref}
      className={cn('min-w-0 overflow-hidden text-ellipsis whitespace-nowrap', steps[step], className)}
      title={typeof children === 'string' ? children : undefined}
    >
      {children}
    </Tag>
  );
}
