// Relatório "Margem por procedimento" (11.4): a margem do período em destaque
// (receita, insumos e comissão) e cada serviço com a margem, o % da receita e
// o custo médio de insumos por atendimento.
import { EmptyState } from '@/components/common/EmptyState';
import { Destaque, Secao } from '@/features/relatorios/RelatorioUI';
import { cn } from '@/lib/cn';
import { moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import type { RelatorioMargem } from './margem';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioRelatorio = iconeSistema('vazio-relatorio');

export function RelatorioMargemView({ relatorio, cortado }: { relatorio: RelatorioMargem | null; cortado: boolean }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  if (!relatorio || relatorio.atendimentos === 0) return <EmptyState icon={<VazioRelatorio />} title={t('insumos.margem.vazio')} />;
  const r = relatorio;
  const pct = (p: number | null) => (p == null ? t('insumos.margem.semReceita') : `${p.toLocaleString(lang, { maximumFractionDigits: 1 })}%`);

  return (
    <div className="flex flex-col gap-8">
      {cortado && (
        <p className="rounded-xl bg-status-warning/10 p-3 text-sm text-ink" role="note">
          {t('insumos.margem.cortado')}
        </p>
      )}
      <Destaque
        label={t('insumos.margem.total')}
        value={`${moeda(r.margem)} · ${pct(r.pct)}`}
        partes={[
          { label: t('insumos.margem.receita'), value: moeda(r.receita) },
          { label: t('insumos.margem.insumos'), value: moeda(r.custoInsumos) },
          { label: t('insumos.margem.comissao'), value: moeda(r.comissao) },
        ]}
      />

      {r.aReceber > 0 && (
        <p className="num -mt-5 text-sm text-ink-muted" role="note">
          {t('insumos.margem.recebidoNota', { recebido: moeda(r.recebido), falta: moeda(r.aReceber) })}
        </p>
      )}

      <Secao eyebrow={t('insumos.margem.eyebrow')} titulo={t('insumos.margem.porServico')}>
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
          {r.porServico.map((s) => (
            <li key={s.servicoId ?? 'sem'} className="flex items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-display text-lg font-bold leading-snug text-primary">{s.servicoNome ?? t('insumos.margem.semServico')}</p>
                <p className="num text-sm text-ink-muted">
                  {t(s.atendimentos === 1 ? 'insumos.margem.atendimentoUm' : 'insumos.margem.atendimentosN', { n: s.atendimentos })}
                  {' · '}
                  {t('insumos.margem.linha', { receita: moeda(s.receita), insumos: moeda(s.custoInsumos), comissao: moeda(s.comissao) })}
                </p>
                <p className="num text-xs text-ink-muted">
                  {t('insumos.margem.porAtendimento', { valor: moeda(s.custoPorAtendimento) })}
                  {s.aReceber > 0 && ` · ${t('insumos.margem.faltaReceber', { valor: moeda(s.aReceber) })}`}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className={cn('num font-semibold', s.margem < 0 ? 'text-status-error' : 'text-ink')}>{moeda(s.margem)}</p>
                <p className="num text-xs text-ink-muted">{pct(s.pct)}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-ink-muted">{t('insumos.margem.nota')}</p>
      </Secao>
    </div>
  );
}
