// "Insumos usados" no formulário do serviço (item 11.4): quanto de cada
// insumo o procedimento gasta. Na conclusão do atendimento o banco baixa
// essas quantidades do estoque (a evolução pode trocar o lote ou a
// quantidade). Mostra o custo estimado pela próxima unidade a sair e a margem
// sobre o preço. Grava depois do serviço salvo (salvar_receita_servico).
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { insumosRepo } from '@/repositories/insumos';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SecaoForm } from '@/components/common/SecaoForm';
import { moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import { custoDaReceita, custoUnitario, itensDaReceita, lerNumero, margem, type ItemReceita } from './insumos';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');

export function ReceitaInsumos({
  itens,
  onChange,
  preco,
}: {
  itens: ItemReceita[];
  onChange: (itens: ItemReceita[]) => void;
  preco: number;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const { data: insumos = [] } = useQuery({
    queryKey: ['insumos', 'lista', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => insumosRepo.listar(clinicaAtivaId as string),
  });

  const porId = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);
  const custos = useMemo(() => new Map(insumos.map((i) => [i.id, i.custoAtual])), [insumos]);
  const custo = custoDaReceita(itens, custos);
  const m = margem(preco, custo);
  const usados = new Set(itens.map((i) => i.insumoId));
  const disponiveis = insumos.filter((i) => i.ativo || usados.has(i.id));

  const trocar = (k: number, p: Partial<ItemReceita>) => onChange(itens.map((it, j) => (j === k ? { ...it, ...p } : it)));

  return (
    <div className="mt-8">
      <SecaoForm
        eyebrow={t('insumos.receita.eyebrow')}
        titulo={t('insumos.receita.titulo')}
        apoio={t('insumos.receita.apoio')}
      >
        <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
          {insumos.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('insumos.receita.semInsumos')}</p>
          ) : (
            <>
              {itens.length === 0 && <p className="text-sm text-ink-muted">{t('insumos.receita.vazia')}</p>}
              {itens.map((it, k) => {
                const ins = porId.get(it.insumoId);
                const q = lerNumero(it.quantidade);
                const repetido = !!it.insumoId && itens.findIndex((x) => x.insumoId === it.insumoId) !== k;
                const qtdRuim = !!it.insumoId && (q == null || q <= 0);
                return (
                  <div key={k} className="flex flex-wrap items-start gap-3 border-b border-divider pb-4 last:border-0 last:pb-0">
                    <div className="min-w-0 flex-1 basis-56">
                      <label className="label" htmlFor={`receita-insumo-${k}`}>
                        {t('insumos.receita.insumo')}
                      </label>
                      <select
                        id={`receita-insumo-${k}`}
                        className="input-field"
                        value={it.insumoId}
                        onChange={(e) => trocar(k, { insumoId: e.target.value })}
                      >
                        <option value="">{t('insumos.receita.escolha')}</option>
                        {disponiveis.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.nome} ({i.unidade})
                          </option>
                        ))}
                      </select>
                      {repetido && <p className="mt-1 text-sm text-status-error">{t('insumos.receita.repetido')}</p>}
                    </div>
                    <div className="w-36">
                      <Input
                        label={t('insumos.receita.quantidade')}
                        inputMode="decimal"
                        className="num"
                        value={it.quantidade}
                        rightIcon={ins ? <span className="text-xs text-ink-muted">{ins.unidade}</span> : undefined}
                        error={qtdRuim ? t('insumos.erro.quantidade') : undefined}
                        onChange={(e) => trocar(k, { quantidade: e.target.value })}
                      />
                    </div>
                    <div className="flex items-end gap-2 self-stretch">
                      {ins && q != null && q > 0 && (
                        <p className="num pb-3 text-sm text-ink-muted">
                          {t('insumos.receita.custoItem', { valor: moeda(q * ins.custoAtual), un: custoUnitario(ins.custoAtual, lang) })}
                        </p>
                      )}
                      <Button
                        variant="text"
                        size="sm"
                        className="mb-1"
                        aria-label={t('insumos.receita.remover')}
                        onClick={() => onChange(itens.filter((_, j) => j !== k))}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
              <div>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Adicionar />}
                  onClick={() => onChange([...itens, { insumoId: '', quantidade: '' }])}
                >
                  {t('insumos.receita.adicionar')}
                </Button>
              </div>
              {itensDaReceita(itens).length > 0 && (
                <dl className="grid grid-cols-2 gap-3 border-t border-divider pt-4 text-sm">
                  <div>
                    <dt className="eyebrow-sm">{t('insumos.receita.custoEstimado')}</dt>
                    <dd className="num font-display text-lg font-bold text-primary">{moeda(custo)}</dd>
                  </div>
                  <div>
                    <dt className="eyebrow-sm">{t('insumos.receita.margem')}</dt>
                    <dd className="num font-display text-lg font-bold text-primary">
                      {moeda(m.valor)}
                      {m.pct != null && <span className="ml-1 text-sm font-normal text-ink-muted">({Math.round(m.pct)}%)</span>}
                    </dd>
                  </div>
                </dl>
              )}
            </>
          )}
        </div>
      </SecaoForm>
    </div>
  );
}
