import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Posicao = { x: number; y: number; w: number; h: number; r: string };

// A opção marcada é filha direta com `aria-*`; quando a cor fica num elemento de dentro
// (ex.: a barra de baixo, em que o link envolve a pílula), esse elemento leva `data-marcada`.
const MARCADA =
  ':scope > [aria-pressed="true"], :scope > [aria-selected="true"], :scope > [aria-checked="true"], :scope [data-marcada]';

/**
 * Posição da opção dentro do grupo, com fração de pixel: `offsetWidth` arredonda
 * (160,5 vira 161) e a pílula passaria da faixa, que ganharia o esmaecido de rolagem.
 * O centro vem do retângulo na tela, que o `press` (encolhe a partir do centro) não
 * move; o tamanho vem do estilo calculado, que o `press` não muda.
 * Sem layout (jsdom), fica com os `offset*`.
 */
function medida(box: HTMLElement, el: HTMLElement): Posicao {
  const cs = getComputedStyle(el);
  const b = box.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const w = parseFloat(cs.width);
  const h = parseFloat(cs.height);
  if (!b.width || !(w > 0) || !(h > 0)) {
    return { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight, r: cs.borderRadius };
  }
  const cx = (r.left + r.right) / 2 - b.left - box.clientLeft + box.scrollLeft;
  const cy = (r.top + r.bottom) / 2 - b.top - box.clientTop + box.scrollTop;
  return { x: cx - w / 2, y: cy - h / 2, w, h, r: cs.borderRadius };
}

/**
 * Pílula deslizante (DESIGN.md › Movimento › Escolha única): em todo grupo em que
 * só uma opção fica marcada (abas, chips de filtro, segmentos), a cor da opção
 * marcada é uma pílula só, que desliza até a nova opção em vez de trocar de lugar.
 *
 * Uso: o contêiner recebe `ref`, `{...grupo}` e `relative`; `{pilula}` vem antes
 * das opções; cada opção marca a escolha com `aria-pressed`, `aria-selected` ou
 * `aria-checked` e põe o conteúdo num `<span className="relative ...">`, para o
 * texto ficar por cima da pílula. A opção marcada pode manter as próprias cores:
 * com a pílula medida, o `[data-deslizante]` do index.css apaga o fundo dela.
 *
 * Antes da primeira medida (e no jsdom) nada muda: a opção marcada leva a cor como antes.
 *
 * `classe` troca a cor da pílula (o padrão é o verde da marca); use quando a opção
 * marcada tem outra cor (ex.: vermelho de erro).
 */
export function usePilulaDeslizante<E extends HTMLElement>(chave: unknown, classe = 'bg-primary shadow-card') {
  const ref = useRef<E>(null);
  const [pos, setPos] = useState<Posicao | null>(null);
  // Só anima depois de já estar no lugar: ao abrir a tela a pílula não atravessa o grupo.
  const [anima, setAnima] = useState(false);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const medir = () => {
      const el = box.querySelector<HTMLElement>(MARCADA);
      const nova = el && el.offsetWidth > 0 ? medida(box, el) : null;
      setPos((p) =>
        p && nova && p.x === nova.x && p.y === nova.y && p.w === nova.w && p.h === nova.h && p.r === nova.r ? p : nova,
      );
    };
    medir();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(medir);
    ro.observe(box);
    for (const filho of Array.from(box.children)) ro.observe(filho);
    return () => ro.disconnect();
  }, [chave]);

  // Liga a transição um quadro depois de a pílula aparecer. Depende só de "tem pílula":
  // medidas novas (fonte carregando, barra encolhendo) não podem adiar isso.
  const temPos = pos !== null;
  useEffect(() => {
    if (!temPos || anima) return;
    const id = requestAnimationFrame(() => setAnima(true));
    return () => cancelAnimationFrame(id);
  }, [temPos, anima]);

  const pilula = pos ? (
    <span
      data-pilula
      aria-hidden
      className={cn(
        'pointer-events-none absolute left-0 top-0',
        classe,
        anima && 'transition-[transform,width,height,border-radius] duration-base ease-brand',
      )}
      style={{ transform: `translate(${pos.x}px, ${pos.y}px)`, width: `${pos.w}px`, height: `${pos.h}px`, borderRadius: pos.r }}
    />
  ) : null;

  return { ref, pilula, grupo: { 'data-deslizante': pos ? '' : undefined } };
}

/**
 * O mesmo, pronto: um `<div relative>` com a pílula dentro. Serve para grupo que
 * nasce num `.map` (o hook não pode ir dentro do laço) e para trocar só o contêiner.
 * As opções continuam sendo filhas diretas e põem o conteúdo num `<span className="relative">`.
 */
export function GrupoDeslizante({
  valor,
  classePilula,
  className,
  children,
  ...resto
}: {
  valor: unknown;
  classePilula?: string;
  className?: string;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'className'>) {
  const { ref, pilula, grupo } = usePilulaDeslizante<HTMLDivElement>(valor, classePilula);
  return (
    <div ref={ref} {...resto} {...grupo} className={cn('relative', className)}>
      {pilula}
      {children}
    </div>
  );
}
