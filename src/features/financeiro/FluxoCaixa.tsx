// Aba "Fluxo de caixa" do financeiro (item 11.1.3): o que entrou e saiu no
// período e o que está previsto, agrupado por dia, semana ou mês. Números no
// topo, gráfico (entradas para cima, saídas para baixo, previsto hachurado) e a
// tabela com os mesmos números.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { fluxoRepo } from '@/repositories/fluxo';
import { GraficoFluxo } from '@/components/charts/Graficos';
import { CHART_ENTRADA, CHART_SAIDA } from '@/theme/tokens';
import { moeda } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useI18n, useT } from '@/i18n';
import { hojeLocal } from './despesas';
import { agruparFluxo, janelaFluxo, moverJanela, totaisFluxo, type Agrupamento } from './fluxo';

const AGRUPAMENTOS: Agrupamento[] = ['dia', 'semana', 'mes'];

export function FluxoCaixa({ clinicaId }: { clinicaId: string }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [ag, setAg] = useState<Agrupamento>('dia');
  const [ref, setRef] = useState(hojeLocal());
  const { de, ate } = janelaFluxo(ag, ref);

  const { data: dias = [], isLoading } = useQuery({
    queryKey: ['financeiro', 'fluxo', clinicaId, de, ate],
    queryFn: () => fluxoRepo.periodo(clinicaId, de, ate),
  });

  const periodos = agruparFluxo(dias, ag, lang);
  const tot = totaisFluxo(dias);
  const [ano, mes] = ref.split('-').map(Number);
  const nomeJanela =
    ag === 'mes'
      ? String(ano)
      : (() => {
          const s = new Date(ano, mes - 1, 1).toLocaleDateString(lang, { month: 'long', year: 'numeric' });
          return s.charAt(0).toLocaleUpperCase(lang) + s.slice(1);
        })();

  const cartoes = [
    { id: 'entradas', rotulo: t('financeiro.fluxoEntrou'), valor: tot.entradas, cor: 'text-primary' },
    { id: 'saidas', rotulo: t('financeiro.fluxoSaiu'), valor: tot.saidas, cor: 'text-ink' },
    { id: 'saldo', rotulo: t('financeiro.fluxoSaldo'), valor: tot.saldo, cor: tot.saldo < 0 ? 'text-status-error' : 'text-primary' },
    { id: 'previsto', rotulo: t('financeiro.fluxoPrevisto'), valor: tot.saldoPrevisto, cor: 'text-ink', apoio: t('financeiro.fluxoPrevistoApoio', { entrar: moeda(tot.entradasPrevistas), sair: moeda(tot.saidasPrevistas) }) },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Filtros numa linha: agrupar e a janela */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="radiogroup" aria-label={t('financeiro.fluxoAgrupar')} className="concentric inline-flex gap-1 border border-divider bg-bg-card p-1 shadow-card">
          {AGRUPAMENTOS.map((a) => (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={ag === a}
              onClick={() => setAg(a)}
              className={cn(
                'press h-9 rounded-xl px-4 text-sm font-semibold transition-colors',
                ag === a ? 'bg-primary text-white' : 'text-ink-muted hover:bg-bg',
              )}
            >
              {t(`financeiro.fluxo.${a}`)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="icon-btn press" onClick={() => setRef(moverJanela(ag, ref, -1))} aria-label={t('financeiro.fluxoAnterior')}>
            <ChevronLeft className="h-5 w-5" />
          </button>
          <p className="min-w-36 text-center font-display text-lg font-bold text-primary">{nomeJanela}</p>
          <button type="button" className="icon-btn press" onClick={() => setRef(moverJanela(ag, ref, 1))} aria-label={t('financeiro.fluxoProximo')}>
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cartoes.map((c) => (
          <div key={c.id} data-testid={`fluxo-${c.id}`} className="rounded-2xl bg-bg-card p-4 shadow-card">
            <p className="text-sm text-ink-muted">{c.rotulo}</p>
            <p className={cn('num mt-1 text-xl font-bold md:text-2xl', c.cor)}>{moeda(c.valor)}</p>
            {c.apoio && <p className="mt-1 text-xs text-ink-muted">{c.apoio}</p>}
          </div>
        ))}
      </div>

      <section className="rounded-2xl bg-bg-card p-4 shadow-card">
        <div data-testid="fluxo-legenda" className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-3 w-3 rounded-sm" style={{ background: CHART_ENTRADA }} />
            {t('financeiro.fluxoEntradas')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-3 w-3 rounded-sm" style={{ background: CHART_SAIDA }} />
            {t('financeiro.fluxoSaidas')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="h-3 w-3 rounded-sm border border-ink/40"
              style={{ background: 'repeating-linear-gradient(45deg, currentColor 0 2px, transparent 2px 5px)' }}
            />
            {t('financeiro.fluxoPrevistoLegenda')}
          </span>
        </div>
        {isLoading ? (
          <div className="skeleton h-[260px] rounded-xl" aria-busy="true" />
        ) : (
          <GraficoFluxo
            dados={periodos}
            formatar={moeda}
            titulo={t('financeiro.fluxoGrafico', { periodo: nomeJanela })}
            rotulos={{
              entrou: t('financeiro.fluxoEntrou'),
              saiu: t('financeiro.fluxoSaiu'),
              aEntrar: t('financeiro.fluxoAEntrar'),
              aSair: t('financeiro.fluxoASair'),
              saldo: t('financeiro.fluxoSaldo'),
            }}
          />
        )}
      </section>

      {/* Tabela com os mesmos números (só os períodos com movimento) */}
      {!isLoading && (
        <div className="table-scroll overflow-x-auto rounded-2xl bg-bg-card shadow-card">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-divider text-left text-ink-muted">
                <th className="px-4 py-3 font-semibold">{t('financeiro.fluxoPeriodo')}</th>
                <th className="px-4 py-3 text-right font-semibold">{t('financeiro.fluxoEntrou')}</th>
                <th className="px-4 py-3 text-right font-semibold">{t('financeiro.fluxoSaiu')}</th>
                <th className="px-4 py-3 text-right font-semibold">{t('financeiro.fluxoSaldo')}</th>
                <th className="px-4 py-3 text-right font-semibold">{t('financeiro.fluxoPrevisto')}</th>
              </tr>
            </thead>
            <tbody>
              {periodos
                .filter((p) => p.entradas || p.saidas || p.entradasPrevistas || p.saidasPrevistas || ag !== 'dia')
                .map((p) => {
                  const saldo = p.entradas - p.saidas;
                  const previsto = p.entradasPrevistas - p.saidasPrevistas;
                  return (
                    <tr key={p.de} className="border-b border-divider last:border-0">
                      <td className="px-4 py-3 text-ink">{p.rotuloLongo}</td>
                      <td className="num px-4 py-3 text-right text-ink">{moeda(p.entradas)}</td>
                      <td className="num px-4 py-3 text-right text-ink">{moeda(p.saidas)}</td>
                      <td className={cn('num px-4 py-3 text-right font-semibold', saldo < 0 ? 'text-status-error' : 'text-ink')}>{moeda(saldo)}</td>
                      <td className="num px-4 py-3 text-right text-ink-muted">{previsto ? moeda(previsto) : ''}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-ink-muted">{t('financeiro.fluxoDica')}</p>
    </div>
  );
}
