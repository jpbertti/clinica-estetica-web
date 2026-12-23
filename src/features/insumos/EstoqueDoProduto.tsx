// Na evolução (item 11.4): ligar o produto usado a um insumo do estoque e,
// se quiser, ao lote. Com o insumo, o banco dá baixa (com quantidade, ela vale
// no lugar da receita do serviço; sem quantidade, só escolhe o lote). O nome,
// a unidade e, com o lote, o número e a validade vêm do estoque.
import type { ProdutoEvolucao } from '@/features/evolucao/evolucao';
import type { LoteInsumo } from '@/repositories/insumos';
import { dataBR } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import { quantidade, type InsumoResumo } from './insumos';
import { mudancaDoInsumo, mudancaDoLote } from './evolucaoInsumo';

export function EstoqueDoProduto({
  indice,
  produto,
  insumos,
  lotes,
  onChange,
}: {
  indice: number;
  produto: ProdutoEvolucao;
  insumos: InsumoResumo[];
  lotes: LoteInsumo[];
  onChange: (p: Partial<ProdutoEvolucao>) => void;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const escolhido = insumos.find((i) => i.id === produto.insumoId);
  const opcoes = insumos.filter((i) => i.ativo || i.id === produto.insumoId);
  const lotesDele = lotes.filter((l) => l.insumoId === produto.insumoId && (l.saldo > 0 || l.id === produto.loteId));

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label className="label" htmlFor={`estoque-insumo-${indice}`}>
          {t('insumos.evolucao.insumo')}
        </label>
        <select
          id={`estoque-insumo-${indice}`}
          className="input-field"
          value={produto.insumoId ?? ''}
          onChange={(e) => onChange(mudancaDoInsumo(insumos.find((i) => i.id === e.target.value)))}
        >
          <option value="">{t('insumos.evolucao.semEstoque')}</option>
          {opcoes.map((i) => (
            <option key={i.id} value={i.id}>
              {i.nome} ({i.unidade})
            </option>
          ))}
        </select>
      </div>
      {escolhido && (
        <div>
          <label className="label" htmlFor={`estoque-lote-${indice}`}>
            {t('insumos.evolucao.lote')}
          </label>
          <select
            id={`estoque-lote-${indice}`}
            className="input-field"
            value={produto.loteId ?? ''}
            onChange={(e) => onChange(mudancaDoLote(lotesDele.find((l) => l.id === e.target.value)))}
          >
            <option value="">{t('insumos.evolucao.loteAutomatico')}</option>
            {lotesDele.map((l) => (
              <option key={l.id} value={l.id}>
                {[
                  l.lote ? t('insumos.lote.numero', { lote: l.lote }) : t('insumos.lote.semNumero'),
                  l.validade ? t('insumos.lote.validade', { data: dataBR(l.validade, lang) }) : null,
                  quantidade(l.saldo, escolhido.unidade, lang),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </option>
            ))}
          </select>
        </div>
      )}
      {escolhido && <p className="text-xs text-ink-muted sm:col-span-2">{t('insumos.evolucao.dica')}</p>}
    </div>
  );
}
