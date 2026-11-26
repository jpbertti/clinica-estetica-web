import type { ReactNode } from 'react';

/** Seção de formulário: sobretítulo, título em Playfair, apoio em cinza e ação opcional à direita. */
export function SecaoForm({
  eyebrow,
  titulo,
  apoio,
  acao,
  children,
}: {
  eyebrow: string;
  titulo: string;
  apoio?: string;
  acao?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="mb-4 flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{eyebrow}</p>
          <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{titulo}</h2>
          {apoio && <p className="mt-1 text-sm text-ink-muted">{apoio}</p>}
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}
