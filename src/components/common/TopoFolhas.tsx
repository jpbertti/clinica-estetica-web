import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { PageHeader } from './PageHeader';

/**
 * Arte de folhas do topo da área da cliente (DESIGN.md › Topo da área da cliente).
 * Fica atrás do conteúdo da seção (`relative isolate`). No celular, a arte vertical
 * (a larga punha a estrela em cima do subtítulo) e um degradê que funde o fim da
 * imagem com o fundo da página.
 */
export function FundoFolhas() {
  return (
    <>
      <picture aria-hidden>
        <source media="(min-width: 768px)" srcSet="/clinicas/fundo-computador.webp" />
        <img
          src="/clinicas/fundo-celular.webp"
          alt=""
          loading="eager"
          decoding="async"
          className="absolute inset-0 -z-10 h-full w-full object-cover object-right-top"
        />
      </picture>
      <span aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-16 bg-gradient-to-b from-transparent to-bg md:hidden" />
    </>
  );
}

/**
 * Topo com folhas das telas da área da cliente: celular de ponta a ponta; tablet e
 * computador, faixa arredondada alinhada ao conteúdo. A tela fica sem recuo
 * (`-mx-4 -mt-6 md:-mx-6 lg:-mx-8`) e o conteúdo de baixo usa `gutter`.
 */
export function TopoFolhas({
  titulo,
  subtitulo,
  voltar = true,
  acoes,
  children,
  className,
}: {
  titulo: ReactNode;
  subtitulo?: ReactNode;
  voltar?: boolean | string | (() => void);
  acoes?: ReactNode;
  /** Conteúdo extra dentro da faixa (ex.: o cartão do perfil). */
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('relative isolate overflow-hidden md:mx-6 md:mt-6 md:rounded-2xl lg:mx-8', className)}>
      <FundoFolhas />
      {/* Celular: o título fica à esquerda da estrela da arte. */}
      <div className={cn('px-4 pt-6 md:px-8', acoes ? 'md:max-w-none' : 'max-w-[70%] md:max-w-none', !children && 'pb-6 md:pb-8')}>
        <PageHeader back={voltar} title={titulo} subtitle={subtitulo} actions={acoes} className="mb-0 border-b-0 pb-0" />
      </div>
      {children}
    </section>
  );
}
