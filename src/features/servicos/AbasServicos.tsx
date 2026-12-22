import { useEffect, useRef } from 'react';
import { useT } from '@/i18n';
import { TabItem } from './CartoesServicos';
import type { TabKey } from './estadoServicos';

/** Ordem das abas da página da clínica: a mesma no toque e no arrasto lateral. */
export const ORDEM_ABAS: { aba: TabKey; label: string }[] = [
  { aba: 'procedimentos', label: 'appCliente.svcs.tabProcedures' },
  { aba: 'detalhes', label: 'appCliente.svcs.tabDetails' },
  { aba: 'profissionais', label: 'appCliente.svcs.tabTeam' },
  { aba: 'pacotes', label: 'appCliente.svcs.tabPackages' },
  { aba: 'avaliacoes', label: 'appCliente.svcs.tabReviews' },
];

/** Faixa de abas da clínica. A aba ativa sempre fica à vista (rola a faixa até ela). */
export function AbasServicos({ ativa, onTrocar }: { ativa: TabKey; onTrocar: (aba: TabKey) => void }) {
  const t = useT();
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = navRef.current;
    const botao = nav?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!nav || !botao || typeof nav.scrollTo !== 'function') return;
    const n = nav.getBoundingClientRect();
    const b = botao.getBoundingClientRect();
    nav.scrollTo({ left: nav.scrollLeft + (b.left - n.left) - (n.width - b.width) / 2, behavior: 'smooth' });
  }, [ativa]);

  return (
    <nav ref={navRef} className="no-scrollbar fade-x mx-auto flex max-w-3xl items-center justify-between gap-3 overflow-x-auto px-4 md:px-6">
      {ORDEM_ABAS.map(({ aba, label }) => (
        <TabItem key={aba} label={t(label)} active={ativa === aba} onClick={() => onTrocar(aba)} />
      ))}
    </nav>
  );
}
