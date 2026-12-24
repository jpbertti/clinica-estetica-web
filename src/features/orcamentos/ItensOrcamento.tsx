// Itens e totais do orçamento, só leitura: na página do orçamento (equipe) e
// no link da cliente. Cada item mostra a quantidade do jeito do tipo (sessões,
// pacotes ou unidades) e, no pacote, os serviços que ele abre.
import { iconeSistema } from '@/components/icons/IconeSistema';
import { moeda } from '@/utils/format';
import { useT, type TParams } from '@/i18n';
import type { DescontoTipo, TipoItem } from './orcamentos';

const Brilho = iconeSistema('brilho');
const Pacotes = iconeSistema('vazio-pacotes');

type T = (k: string, p?: TParams) => string;

/** "3 sessões", "1 pacote", "2 unidades". */
export function rotuloQuantidade(t: T, tipo: TipoItem, n: number): string {
  const um = n === 1;
  if (tipo === 'servico') return t(um ? 'orcamento.qtdSessao' : 'orcamento.qtdSessoes', { n });
  if (tipo === 'pacote') return t(um ? 'orcamento.qtdPacote' : 'orcamento.qtdPacotes', { n });
  return t(um ? 'orcamento.qtdUnidade' : 'orcamento.qtdUnidades', { n });
}

const Produtos = iconeSistema('produtos');

export function IconeItem({ tipo }: { tipo: TipoItem }) {
  const Icone = tipo === 'servico' ? Brilho : tipo === 'pacote' ? Pacotes : Produtos;
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-soft-green text-primary" aria-hidden>
      <Icone className="h-4 w-4" />
    </span>
  );
}

export interface LinhaItem {
  chave: string;
  tipo: TipoItem;
  nome: string;
  quantidade: number;
  valorUnitario: number;
  valorBruto: number;
  servicos?: { nome: string; sessoes: number }[];
  /** Extra embaixo do item (ex.: "Entregue em…" ou o botão Entregar). */
  extra?: React.ReactNode;
}

export function ItensOrcamento({
  itens,
  subtotal,
  descontoTipo,
  descontoValor,
  total,
  sinalPercentual,
  valorSinal,
}: {
  itens: LinhaItem[];
  subtotal: number;
  descontoTipo: DescontoTipo | null;
  descontoValor: number;
  total: number;
  sinalPercentual?: number | null;
  valorSinal?: number | null;
}) {
  const t = useT();
  const desconto = Math.round((subtotal - total) * 100) / 100;
  return (
    <div className="rounded-2xl bg-bg-card p-4 shadow-card">
      <ul className="divide-y divide-divider">
        {itens.map((i) => (
          <li key={i.chave} className="flex items-start gap-3 py-3 first:pt-0">
            <IconeItem tipo={i.tipo} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink">{i.nome}</p>
              <p className="num text-sm text-ink-muted">
                {rotuloQuantidade(t, i.tipo, i.quantidade)}
                {i.quantidade > 1 && ` · ${t('orcamento.cada', { valor: moeda(i.valorUnitario) })}`}
              </p>
              {i.tipo === 'pacote' && i.servicos && i.servicos.length > 0 && (
                <p className="text-sm text-ink-muted">
                  {i.servicos.map((s) => `${s.nome} (${rotuloQuantidade(t, 'servico', s.sessoes)})`).join(', ')}
                </p>
              )}
              {i.extra}
            </div>
            <p className="num shrink-0 font-semibold text-ink">{moeda(i.valorBruto)}</p>
          </li>
        ))}
      </ul>
      <dl className="mt-2 space-y-1 border-t border-divider pt-3 text-sm">
        {desconto > 0 && (
          <>
            <div className="flex justify-between gap-3 text-ink-muted">
              <dt>{t('orcamento.subtotal')}</dt>
              <dd className="num">{moeda(subtotal)}</dd>
            </div>
            <div className="flex justify-between gap-3 text-ink-muted">
              <dt>
                {descontoTipo === 'percentual'
                  ? t('orcamento.descontoPct', { pct: String(descontoValor).replace('.', ',') })
                  : t('orcamento.desconto')}
              </dt>
              <dd className="num">- {moeda(desconto)}</dd>
            </div>
          </>
        )}
        <div className="flex items-baseline justify-between gap-3 pt-1">
          <dt className="font-semibold text-ink">{t('orcamento.total')}</dt>
          <dd className="num font-display text-2xl font-bold text-primary">{moeda(total)}</dd>
        </div>
        {sinalPercentual != null && valorSinal != null && (
          <div className="flex justify-between gap-3 text-ink-muted">
            <dt>{t('orcamento.sinalDe', { pct: sinalPercentual })}</dt>
            <dd className="num">{moeda(valorSinal)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}
