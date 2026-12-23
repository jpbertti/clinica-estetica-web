// Itens e total do link de pagamento, só leitura: na página do link (equipe)
// e no link público. Cada item tem o ícone do tipo (agendamento, produto ou
// item livre) e, na equipe, um extra embaixo (entregue, botão Entregar).
import { iconeSistema } from '@/components/icons/IconeSistema';
import { moeda } from '@/utils/format';
import { useT } from '@/i18n';
import type { TipoItemLink } from './linksPagamento';

const Calendario = iconeSistema('calendario');
const Produtos = iconeSistema('produtos');
const ValorLivre = iconeSistema('valor-livre');

export function IconeItemLink({ tipo }: { tipo: TipoItemLink }) {
  const Icone = tipo === 'agendamento' ? Calendario : tipo === 'produto' ? Produtos : ValorLivre;
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-soft-green text-primary" aria-hidden>
      <Icone className="h-4 w-4" />
    </span>
  );
}

export interface LinhaItemLink {
  chave: string;
  tipo: TipoItemLink;
  nome: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
  extra?: React.ReactNode;
}

export function ItensLink({ itens, total }: { itens: LinhaItemLink[]; total: number }) {
  const t = useT();
  return (
    <div className="rounded-2xl bg-bg-card p-4 shadow-card">
      <ul className="divide-y divide-divider">
        {itens.map((i) => (
          <li key={i.chave} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
            <IconeItemLink tipo={i.tipo} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink">{i.nome}</p>
              <p className="num text-sm text-ink-muted">
                {t(`link.tipo.${i.tipo}`)}
                {i.quantidade > 1 && ` · ${i.quantidade} × ${moeda(i.valorUnitario)}`}
              </p>
              {i.extra}
            </div>
            <span className="num shrink-0 font-semibold text-ink">{moeda(i.valorTotal)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-divider pt-3">
        <span className="font-semibold text-ink">{t('link.total')}</span>
        <span className="num font-display text-2xl font-bold text-primary" data-testid="total">{moeda(total)}</span>
      </div>
    </div>
  );
}
