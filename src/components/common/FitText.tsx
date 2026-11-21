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
}: {
  children: React.ReactNode;
  className?: string;
  steps?: string[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Mede cada degrau direto no elemento e fica com o maior que cabe.
    const fit = () => {
      let chosen = steps.length - 1;
      for (let i = 0; i < steps.length; i++) {
        el.classList.remove(...steps);
        el.classList.add(steps[i]);
        if (el.scrollWidth <= el.clientWidth) {
          chosen = i;
          break;
        }
      }
      el.classList.remove(...steps);
      el.classList.add(steps[chosen]);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [children, steps.join(' ')]);

  return (
    <div
      ref={ref}
      className={cn('min-w-0 overflow-hidden text-ellipsis whitespace-nowrap', steps[step], className)}
      title={typeof children === 'string' ? children : undefined}
    >
      {children}
    </div>
  );
}
