import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

const MARGEM = 8;
const ESPACO = 4;

type Retangulo = { top: number; bottom: number; right: number };

/**
 * Onde o menu abre: embaixo do botão quando cabe; senão em cima; e, se não
 * couber em nenhum dos dois, ocupa a área livre e rola por dentro. A área livre
 * desconta a barra de baixo do celular (`--bottom-nav-h`).
 */
export function posicaoDoMenu({
  ancora,
  alturaMenu,
  alturaJanela,
  larguraJanela,
  barraDeBaixo,
}: {
  ancora: Retangulo;
  alturaMenu: number;
  alturaJanela: number;
  larguraJanela: number;
  barraDeBaixo: number;
}): { top: number; right: number; maxHeight?: number } {
  const right = Math.max(MARGEM, larguraJanela - ancora.right);
  const limiteBaixo = alturaJanela - barraDeBaixo - MARGEM;
  if (ancora.bottom + ESPACO + alturaMenu <= limiteBaixo) return { top: ancora.bottom + ESPACO, right };
  if (ancora.top - ESPACO - alturaMenu >= MARGEM) return { top: ancora.top - ESPACO - alturaMenu, right };
  return { top: MARGEM, right, maxHeight: limiteBaixo - MARGEM };
}

function alturaDaBarraDeBaixo(): number {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--bottom-nav-h');
  return Number.parseFloat(v) || 0;
}

/**
 * Menu suspenso (os "3 pontos"): fica no body, por cima de tudo, e sempre
 * inteiro na tela. Fecha ao tocar fora, ao rolar e ao redimensionar.
 */
export function MenuSuspenso({
  aberto,
  ancoraRef,
  onFechar,
  children,
  className = 'w-56',
}: {
  aberto: boolean;
  ancoraRef: RefObject<HTMLElement | null>;
  onFechar: () => void;
  children: ReactNode;
  className?: string;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number; maxHeight?: number } | null>(null);
  const fecharRef = useRef(onFechar);
  fecharRef.current = onFechar;

  useLayoutEffect(() => {
    if (!aberto) {
      setPos(null);
      return;
    }
    const posicionar = () => {
      const ancora = ancoraRef.current?.getBoundingClientRect();
      const menu = menuRef.current;
      if (!ancora || !menu) return;
      setPos(
        posicaoDoMenu({
          ancora,
          alturaMenu: menu.scrollHeight,
          alturaJanela: window.innerHeight,
          larguraJanela: window.innerWidth,
          barraDeBaixo: alturaDaBarraDeBaixo(),
        }),
      );
    };
    posicionar();
    // Rolar a página fecha; rolar dentro do próprio menu, não.
    const fechar = (e: Event) => {
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) return;
      fecharRef.current();
    };
    window.addEventListener('resize', fechar);
    window.addEventListener('scroll', fechar, true);
    return () => {
      window.removeEventListener('resize', fechar);
      window.removeEventListener('scroll', fechar, true);
    };
  }, [aberto, ancoraRef]);

  if (!aberto) return null;
  return createPortal(
    <>
      <div role="presentation" className="fixed inset-0 z-[80]" onClick={onFechar} />
      <div
        ref={menuRef}
        role="menu"
        className={`fixed z-[81] overflow-y-auto rounded-xl border border-divider bg-bg-card py-1 shadow-elev ${className}`}
        style={{
          top: pos?.top ?? 0,
          right: pos?.right ?? 0,
          maxHeight: pos?.maxHeight,
          visibility: pos ? 'visible' : 'hidden',
        }}
      >
        {children}
      </div>
    </>,
    document.body,
  );
}
