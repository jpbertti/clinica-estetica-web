import type { ComponentType } from 'react';

/** Item de navegação (menu lateral, barra de baixo, "Mais" e menu da conta). */
export type NavItem = {
  to: string;
  /** Chave de tradução do rótulo. */
  label: string;
  icon: ComponentType<{ className?: string }>;
  /** Ativo só na rota exata (ex.: o Painel em /admin). */
  end?: boolean;
};

/** A rota atual pertence a este item? */
export function navAtivo(item: NavItem, pathname: string) {
  if (item.end) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(item.to + '/');
}
