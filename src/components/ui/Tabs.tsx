import { useEffect, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { usePilulaDeslizante } from './PilulaDeslizante';

export type TabItem<T> = { id: T; label: string; icon?: ReactNode };

/**
 * Abas segmentadas do painel (DESIGN.md › Abas). Ocupam a largura toda e dividem
 * o espaço por igual, tenham 2 ou 13 abas, mas nenhuma fica mais estreita que o
 * próprio conteúdo (`min-w-max`: ícone e palavra inteiros). Quando não cabem na largura,
 * a faixa rola para o lado sem barra e ganha setas ‹ › (aba anterior e próxima)
 * e o contador "3 de 13" embaixo.
 *
 * A cor da aba ativa é a pílula deslizante (`usePilulaDeslizante`).
 */
export function Tabs<T extends string | number>({
  items,
  value,
  onChange,
  className,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  const t = useT();
  const { ref, pilula, grupo } = usePilulaDeslizante<HTMLDivElement>(value);
  const [transborda, setTransborda] = useState(false);
  // Com setas a faixa fica mais estreita e continua transbordando; sem elas,
  // só volta a caber se couber de verdade. Por isso não fica piscando.
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const medir = () => setTransborda(box.scrollWidth > box.clientWidth + 1);
    medir();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(medir);
    ro.observe(box);
    return () => ro.disconnect();
  }, [ref, items.length]);

  // Mantém a aba ativa visível quando a faixa rola (ex.: tela aberta direto na última aba).
  useEffect(() => {
    const box = ref.current;
    const ativo = box?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!box || !ativo) return;
    const esq = ativo.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft;
    const dir = esq + ativo.offsetWidth;
    if (esq < box.scrollLeft) box.scrollLeft = esq - 16;
    else if (dir > box.scrollLeft + box.clientWidth) box.scrollLeft = dir - box.clientWidth + 16;
  }, [ref, value, transborda]);

  const indice = items.findIndex((tb) => tb.id === value);
  const seta = (lado: 'antes' | 'depois') => {
    const alvo = items[lado === 'antes' ? indice - 1 : indice + 1];
    const Icone = lado === 'antes' ? ChevronLeft : ChevronRight;
    return (
      <button
        type="button"
        aria-label={t(lado === 'antes' ? 'comum.abaAnterior' : 'comum.proximaAba')}
        onClick={() => alvo && onChange(alvo.id)}
        className={cn(
          'press inline-flex h-10 w-8 shrink-0 items-center justify-center text-ink-muted transition-colors hover:bg-bg hover:text-primary',
          !alvo && 'invisible',
        )}
      >
        <Icone className="h-5 w-5" />
      </button>
    );
  };

  return (
    <div className={className}>
      <div className="concentric flex border border-divider bg-bg-card shadow-card">
        {transborda && seta('antes')}
        <div ref={ref} {...grupo} role="tablist" className="concentric no-scrollbar fade-x relative flex min-w-0 flex-1 gap-1 overflow-x-auto [--p:0px] [--r:0.5rem]">
          {pilula}
          {items.map((tb) => {
            const ativo = tb.id === value;
            return (
              <button
                key={String(tb.id)}
                type="button"
                role="tab"
                aria-selected={ativo}
                onClick={() => onChange(tb.id)}
                className={cn(
                  'press inline-flex h-10 min-w-max flex-1 basis-0 items-center justify-center whitespace-nowrap px-4 text-sm font-semibold transition-colors duration-base',
                  ativo ? 'bg-primary text-white shadow-card' : 'text-ink-muted hover:bg-bg',
                )}
              >
                <span className="relative inline-flex items-center gap-2">
                  {tb.icon}
                  {tb.label}
                </span>
              </button>
            );
          })}
        </div>
        {transborda && seta('depois')}
      </div>
      {transborda && indice >= 0 && (
        <p className="num mt-1 text-right text-xs text-ink-muted">
          {t('comum.abaDeTotal', { n: indice + 1, total: items.length })}
        </p>
      )}
    </div>
  );
}
