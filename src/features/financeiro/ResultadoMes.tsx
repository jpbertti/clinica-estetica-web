// Aba "Resultado" do financeiro (item 11.1.4): o resultado do mês pela data em
// que o dinheiro entrou ou saiu, comparado com o mês anterior. Receitas por
// origem, estornos, custo dos produtos, comissões e despesas por categoria.
// Exporta em CSV e em PDF (o documento A4 dos relatórios).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { resultadoRepo } from '@/repositories/resultado';
import { RelatorioPrint } from '@/features/relatorios/RelatorioPrint';
import { useAppConfig } from '@/stores/appConfig';
import { downloadCsv, csvMoney } from '@/utils/exportCsv';
import { moeda } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useI18n, useT } from '@/i18n';
import { hojeLocal, somarMes } from './despesas';
import { montarResultado, variacao, type Par } from './resultado';

const Baixar = iconeSistema('download');

export function ResultadoMes({ clinicaId }: { clinicaId: string }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { nomeComercial, logoUrl } = useAppConfig();
  const [mes, setMes] = useState(hojeLocal().slice(0, 7));

  const { data: linhas = [], isLoading } = useQuery({
    queryKey: ['financeiro', 'resultado', clinicaId, mes],
    queryFn: () => resultadoRepo.doMes(clinicaId, mes),
  });
  const r = montarResultado(linhas);
  const temTaxas = r.taxasPagamento.mes !== 0 || r.taxasPagamento.anterior !== 0;

  const nomeDoMes = (m: string) => {
    const [a, n] = m.split('-').map(Number);
    const s = new Date(a, n - 1, 1).toLocaleDateString(lang, { month: 'long', year: 'numeric' });
    return s.charAt(0).toLocaleUpperCase(lang) + s.slice(1);
  };
  const nomeMes = nomeDoMes(mes);
  const nomeAnterior = nomeDoMes(somarMes(mes, -1));
  const rotulo = (chave: string) => t(`financeiro.res.${chave}`);
  const pct = (p: Par) => {
    const v = variacao(p.mes, p.anterior);
    return v == null ? null : `${v > 0 ? '+' : ''}${v}%`;
  };

  // Linhas na ordem do resultado, para a tela, o CSV e o PDF.
  const ordem: { rotulo: string; par: Par; sinal?: '-' | '='; destaque?: boolean }[] = [
    ...r.receitas.filter((x) => x.mes || x.anterior).map((x) => ({ rotulo: rotulo(x.chave), par: x })),
    { rotulo: t('financeiro.resReceitaBruta'), par: r.receitaBruta, sinal: '=' as const },
    { rotulo: rotulo('estornos'), par: r.estornos, sinal: '-' as const },
    { rotulo: t('financeiro.resReceitaLiquida'), par: r.receitaLiquida, sinal: '=' as const },
    ...(temTaxas ? [{ rotulo: rotulo('taxas_pagamento'), par: r.taxasPagamento, sinal: '-' as const }] : []),
    { rotulo: rotulo('custo_produtos'), par: r.custoProdutos, sinal: '-' as const },
    { rotulo: rotulo('custo_insumos'), par: r.custoInsumos, sinal: '-' as const },
    ...(r.perdasInsumos.mes || r.perdasInsumos.anterior ? [{ rotulo: rotulo('perdas_insumos'), par: r.perdasInsumos, sinal: '-' as const }] : []),
    { rotulo: rotulo('comissoes'), par: r.comissoes, sinal: '-' as const },
    ...r.despesasPorCategoria.map((d) => ({ rotulo: rotulo(d.chave), par: d, sinal: '-' as const })),
    { rotulo: t('financeiro.resResultado'), par: r.resultado, sinal: '=' as const, destaque: true },
  ];

  const exportarCsv = () =>
    downloadCsv(
      `resultado-${mes}`,
      [t('financeiro.resLinha'), nomeMes, nomeAnterior],
      ordem.map((o) => [o.rotulo, csvMoney(o.par.mes), csvMoney(o.par.anterior)]),
    );

  const Valor = ({ par, forte }: { par: Par; forte?: boolean }) => (
    <div className="shrink-0 text-right">
      <p className={cn('num', forte ? 'text-base font-bold' : 'text-sm font-semibold', par.mes < 0 ? 'text-status-error' : 'text-ink')}>
        {moeda(par.mes)}
      </p>
      <p className="num text-xs text-ink-muted">
        {moeda(par.anterior)}
        {pct(par) && <span> · {pct(par)}</span>}
      </p>
    </div>
  );

  const Linha = ({ rotulo: nome, par, forte }: { rotulo: string; par: Par; forte?: boolean }) => (
    <li className="flex items-center justify-between gap-3 px-4 py-3">
      <span className={cn('min-w-0 text-sm', forte ? 'font-semibold text-primary' : 'text-ink')}>{nome}</span>
      <Valor par={par} forte={forte} />
    </li>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button type="button" className="icon-btn press" onClick={() => setMes(somarMes(mes, -1))} aria-label={t('financeiro.mesAnterior')}>
            <ChevronLeft className="h-5 w-5" />
          </button>
          <p className="min-w-36 text-center font-display text-lg font-bold text-primary">{nomeMes}</p>
          <button type="button" className="icon-btn press" onClick={() => setMes(somarMes(mes, 1))} aria-label={t('financeiro.proximoMes')}>
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
        {!isLoading && (
          <div className="flex items-center gap-1">
            <button type="button" className="icon-btn" onClick={exportarCsv} aria-label={t('financeiro.resCsv')} title={t('financeiro.resCsv')}>
              <Baixar className="h-5 w-5" />
            </button>
            <button type="button" className="icon-btn" onClick={() => window.print()} aria-label={t('financeiro.resPdf')} title={t('financeiro.resPdf')}>
              <Printer className="h-5 w-5" />
            </button>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-24 rounded-2xl" />)}
        </div>
      ) : (
        <>
          {/* O resultado em destaque */}
          <section data-testid="resultado-final" className="rounded-2xl bg-bg-card p-5 shadow-card">
            <p className="text-sm text-ink-muted">{t('financeiro.resResultadoDe', { mes: nomeMes })}</p>
            <p className={cn('num mt-1 font-display text-3xl font-bold md:text-4xl', r.resultado.mes < 0 ? 'text-status-error' : 'text-primary')}>
              {moeda(r.resultado.mes)}
            </p>
            <p className="num mt-1 text-sm text-ink-muted">
              {t('financeiro.resAnterior', { mes: nomeAnterior, valor: moeda(r.resultado.anterior) })}
              {pct(r.resultado) && <span className="font-semibold text-ink"> · {pct(r.resultado)}</span>}
            </p>
          </section>

          <p className="text-xs text-ink-muted">{t('financeiro.resLegenda', { anterior: nomeAnterior })}</p>

          <section>
            <h2 className="mb-3 font-display text-xl font-bold text-primary md:text-2xl">{t('financeiro.resReceitas')}</h2>
            <ul aria-label={t('financeiro.resReceitas')} className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {r.receitas.filter((x) => x.mes || x.anterior).map((x) => (
                <Linha key={x.chave} rotulo={rotulo(x.chave)} par={x} />
              ))}
              <Linha rotulo={t('financeiro.resReceitaBruta')} par={r.receitaBruta} forte />
            </ul>
          </section>

          <section>
            <h2 className="mb-3 font-display text-xl font-bold text-primary md:text-2xl">{t('financeiro.resDeducoes')}</h2>
            <ul aria-label={t('financeiro.resDeducoes')} className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              <Linha rotulo={rotulo('estornos')} par={r.estornos} />
              <Linha rotulo={t('financeiro.resReceitaLiquida')} par={r.receitaLiquida} forte />
              {temTaxas && <Linha rotulo={rotulo('taxas_pagamento')} par={r.taxasPagamento} />}
              <Linha rotulo={rotulo('custo_produtos')} par={r.custoProdutos} />
              <Linha rotulo={rotulo('custo_insumos')} par={r.custoInsumos} />
              {(r.perdasInsumos.mes || r.perdasInsumos.anterior) !== 0 && <Linha rotulo={rotulo('perdas_insumos')} par={r.perdasInsumos} />}
              <Linha rotulo={rotulo('comissoes')} par={r.comissoes} />
            </ul>
          </section>

          <section>
            <h2 className="mb-3 font-display text-xl font-bold text-primary md:text-2xl">{t('financeiro.resDespesas')}</h2>
            {r.despesasPorCategoria.length > 0 ? (
              <ul aria-label={t('financeiro.resDespesas')} className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {r.despesasPorCategoria.map((d) => (
                  <Linha key={d.chave} rotulo={rotulo(d.chave)} par={d} />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">{t('financeiro.resSemDespesas')}</p>
            )}
            {r.despesasPorCategoria.length > 0 && (
              <p className="mt-2 flex justify-between px-4 text-sm font-semibold text-ink">
                <span>{t('financeiro.resTotalDespesas')}</span>
                <span className="num">{moeda(r.despesas.mes)}</span>
              </p>
            )}
          </section>

          <p className="text-xs text-ink-muted">{t('financeiro.resDica')}</p>

          <RelatorioPrint
            titulo={t('financeiro.resTitulo')}
            periodoLabel={nomeMes}
            clinicaNome={nomeComercial}
            logoUrl={logoUrl}
            stats={[
              { label: t('financeiro.resReceitaLiquida'), value: moeda(r.receitaLiquida.mes) },
              { label: t('financeiro.resTotalDespesas'), value: moeda(r.despesas.mes) },
              { label: t('financeiro.resResultado'), value: moeda(r.resultado.mes) },
            ]}
            tables={[
              {
                title: t('financeiro.resTitulo'),
                columns: [t('financeiro.resLinha'), nomeMes, nomeAnterior],
                rows: ordem.map((o) => [`${o.sinal === '-' ? '(−) ' : o.sinal === '=' ? '(=) ' : ''}${o.rotulo}`, moeda(o.par.mes), moeda(o.par.anterior)]),
              },
            ]}
          />
        </>
      )}
    </div>
  );
}
