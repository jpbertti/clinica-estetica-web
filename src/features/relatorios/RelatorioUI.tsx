/**
 * Peças do molde de relatório (cartão de destaque, seções, gráfico em cartão,
 * listas com barra de proporção) e as visões que admin e profissional têm iguais
 * (Operacional e Horários de pico). Sem tabelas: no celular elas vazavam da tela.
 */
import type { ReactNode } from 'react';
import { GraficoBarras } from '@/components/charts/Graficos';
import type { OperationalReport, PeakTimeReport } from '@/repositories/reports';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { moeda } from '@/utils/format';
import { cn } from '@/lib/cn';
import { shortDate } from './relatorioUtils';
import { useT, useI18n } from '@/i18n';
import { CHART_PALETTE, COLOR_ACCENT, COLOR_PRIMARY } from '@/theme/tokens';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioRelatorio = iconeSistema('vazio-relatorio');

const CHART_COLORS = CHART_PALETTE;

// ====== Operacional ==============================================
export function OperationalView({ report }: { report: OperationalReport | null }) {
  const tr = useT();
  if (!report) return <Loading variant="relatorio" />;
  const total = report.totalAgendamentos;
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={tr('relatorioDetalhe.op.inPeriod')}
        value={String(total)}
        partes={[
          { label: tr('relatorioDetalhe.op.completed'), value: String(report.concluidos) },
          { label: tr('relatorioDetalhe.op.canceled'), value: String(report.cancelados) },
          { label: tr('relatorioDetalhe.op.noShows'), value: String(report.ausentes) },
        ]}
      />

      <Secao eyebrow={tr('relatorioDetalhe.op.howEyebrow')} titulo={tr('relatorioDetalhe.op.ratesTitle')}>
        {total === 0 ? (
          <EmptyState icon={<VazioRelatorio />} variant="compact" title={tr('relatorioDetalhe.noDataPeriod')} />
        ) : (
          <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
            <Taxa
              nome={tr('relatorioDetalhe.op.cancels')}
              detalhe={tr('relatorioDetalhe.op.ofTotal', { n: report.cancelados, total })}
              pct={report.taxaCancelamento}
              cor="bg-status-error"
            />
            <Taxa
              nome={tr('relatorioDetalhe.op.noShows')}
              detalhe={tr('relatorioDetalhe.op.ofTotal', { n: report.ausentes, total })}
              pct={report.taxaAusencia}
              cor="bg-status-warning"
            />
          </ul>
        )}
      </Secao>

      <Secao eyebrow={tr('relatorioDetalhe.inPeriod')} titulo={tr('relatorioDetalhe.op.apptsByDay')}>
        {report.agendamentosPorDia.length === 0 ? (
          <EmptyState icon={<VazioRelatorio />} variant="compact" title={tr('relatorioDetalhe.noDataPeriod')} />
        ) : (
          <Grafico>
            <GraficoBarras
              dados={report.agendamentosPorDia.map((d) => ({ rotulo: shortDate(d.date), valor: d.value }))}
              nome={tr('relatorioDetalhe.appointments')}
              inteiros
              titulo={tr('relatorioDetalhe.op.apptsByDay')}
            />
          </Grafico>
        )}
      </Secao>
    </div>
  );
}

/** Linha de taxa: nome em Playfair verde, "n de total" em cinza, porcentagem e barra na cor do status. */
export function Taxa({ nome, detalhe, pct, cor }: { nome: string; detalhe: string; pct: number; cor: string }) {
  const lang = useI18n((st) => st.lang);
  return (
    <li className="px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0">
          <span className="block font-display text-lg font-bold leading-snug text-primary">{nome}</span>
          <span className="block text-sm text-ink-muted">{detalhe}</span>
        </span>
        <span className="num shrink-0 text-base font-semibold text-ink">{pct.toLocaleString(lang, { maximumFractionDigits: 1 })}%</span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-divider">
        <div className={cn('h-full rounded-full', cor)} style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
    </li>
  );
}

// ====== Pico =====================================================
/** Nome do dia da semana por extenso (0 = domingo), no idioma da tela. */
function diaPorExtenso(weekday: number, lang: string) {
  const d = new Date(2026, 10, 1 + weekday); // 01/11/2026 é domingo
  // "terça-feira" vira "terça": cabe no cartão e se entende igual.
  const nome = d.toLocaleDateString(lang, { weekday: 'long' }).replace(/-feira$/, '');
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}

export function PeakTimeView({ report, diasSemana }: { report: PeakTimeReport | null; diasSemana: string[] }) {
  const tr = useT();
  const lang = useI18n((st) => st.lang);
  if (!report) return <Loading variant="relatorio" />;
  const hourly = report.dadosPorHora.filter((h) => h.count > 0);
  const total = hourly.reduce((acc, h) => acc + h.count, 0);
  const maxHora = Math.max(0, ...hourly.map((h) => h.count));
  const maxDia = Math.max(0, ...report.dadosPorDiaSemana.map((d) => d.count));
  const horasPico = hourly.filter((h) => h.count === maxHora);
  const diasPico = maxDia > 0 ? report.dadosPorDiaSemana.filter((d) => d.count === maxDia) : [];
  // Dourado só quando algo se destaca: se tudo empata, nenhuma barra é "a mais cheia".
  const destacaHora = horasPico.length < hourly.length;
  const destacaDia = diasPico.length < report.dadosPorDiaSemana.filter((d) => d.count > 0).length;
  const fmtHora = (h: number) => `${String(h).padStart(2, '0')}h`;
  const valorHora =
    horasPico.length === 0 ? tr('comum.semDados')
      : horasPico.length === 1 ? fmtHora(horasPico[0].hour)
        : tr('relatorioDetalhe.peak.tiedHours', { n: horasPico.length });
  const valorDia =
    diasPico.length === 0 ? tr('comum.semDados')
      : diasPico.length <= 3
        ? new Intl.ListFormat(lang, { type: 'conjunction' }).format(
            diasPico.map((d, i) => (i === 0 ? diaPorExtenso(d.weekday, lang) : diaPorExtenso(d.weekday, lang).toLowerCase())),
          )
        : tr('relatorioDetalhe.peak.tiedDays', { n: diasPico.length });
  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={horasPico.length > 1 ? tr('relatorioDetalhe.peak.busiestHours') : tr('relatorioDetalhe.peak.busiestHour')}
        value={valorHora}
        partes={[
          { label: diasPico.length > 1 ? tr('relatorioDetalhe.peak.busiestDays') : tr('relatorioDetalhe.peak.busiestDay'), value: valorDia },
          { label: tr('relatorioDetalhe.appointments'), value: String(total) },
        ]}
      />

      <Secao eyebrow={tr('relatorioDetalhe.peak.dayEyebrow')} titulo={tr('relatorioDetalhe.peak.byHour')}>
        {hourly.length === 0 ? (
          <EmptyState icon={<VazioRelatorio />} variant="compact" title={tr('relatorioDetalhe.noDataPeriod')} />
        ) : (
          <Grafico>
            <GraficoBarras
              dados={hourly.map((h) => ({
                rotulo: fmtHora(h.hour),
                valor: h.count,
                cor: destacaHora && h.count === maxHora ? COLOR_ACCENT : COLOR_PRIMARY,
              }))}
              nome={tr('relatorioDetalhe.appointments')}
              inteiros
              titulo={tr('relatorioDetalhe.peak.byHour')}
            />
            <p className="mt-2 text-sm text-ink-muted">{tr(destacaHora ? 'relatorioDetalhe.peak.goldHint' : 'relatorioDetalhe.peak.tieHint')}</p>
          </Grafico>
        )}
      </Secao>

      <Secao eyebrow={tr('relatorioDetalhe.peak.weekEyebrow')} titulo={tr('relatorioDetalhe.peak.byWeekday')}>
        {maxDia === 0 ? (
          <EmptyState icon={<VazioRelatorio />} variant="compact" title={tr('relatorioDetalhe.noDataPeriod')} />
        ) : (
          <Grafico>
            <GraficoBarras
              dados={report.dadosPorDiaSemana.map((d) => ({
                rotulo: diasSemana[d.weekday],
                valor: d.count,
                cor: destacaDia && d.count === maxDia ? COLOR_ACCENT : COLOR_PRIMARY,
              }))}
              nome={tr('relatorioDetalhe.appointments')}
              inteiros
              titulo={tr('relatorioDetalhe.peak.byWeekday')}
            />
            <p className="mt-2 text-sm text-ink-muted">{tr(destacaDia ? 'relatorioDetalhe.peak.goldHint' : 'relatorioDetalhe.peak.tieHint')}</p>
          </Grafico>
        )}
      </Secao>
    </div>
  );
}

/**
 * Lista de vendas (produtos ou serviços) em cartão único: nome em Playfair verde, detalhe em cinza
 * (quantidade e total vendido), comissão à direita e barra de proporção da comissão.
 * Substitui a tabela, que vazava da tela no celular.
 */
export function ListaVendas({ itens }: { itens: { id: string; nome: string; valor: number; detalhe: string }[] }) {
  const total = itens.reduce((acc, it) => acc + it.valor, 0);
  return (
    <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
      {itens.map((it, i) => (
        <li key={it.id} className="px-4 py-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0">
              <span className="block font-display text-lg font-bold leading-snug text-primary">{it.nome}</span>
              <span className="block text-sm text-ink-muted">{it.detalhe}</span>
            </span>
            <span className="num shrink-0 text-base font-semibold text-ink">{moeda(it.valor)}</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-divider">
            <div
              className="h-full rounded-full"
              style={{
                width: `${total > 0 ? (it.valor / total) * 100 : 0}%`,
                background: CHART_COLORS[i % CHART_COLORS.length],
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

// ====== Helpers UI ===============================================
export function Breakdown({
  data,
  format,
}: {
  data: Record<string, number>;
  format: 'currency' | 'number';
}) {
  const tr = useT();
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return <EmptyState icon={<VazioRelatorio />} variant="compact" title={tr('relatorioDetalhe.noData')} />;
  const total = entries.reduce((acc, [, v]) => acc + v, 0);
  return (
    <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
      {entries.map(([name, value], i) => (
        <li key={name} className="px-4 py-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate font-display text-lg font-bold leading-snug text-primary">{name}</span>
            <span className="num shrink-0 text-base font-semibold text-ink">
              {format === 'currency' ? moeda(value) : value}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-divider">
            <div
              className="h-full rounded-full"
              style={{
                width: `${total > 0 ? (value / total) * 100 : 0}%`,
                background: CHART_COLORS[i % CHART_COLORS.length],
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Total do relatório no cartão escuro, com as partes embaixo (molde do Painel). */
export function Destaque({ label, value, partes }: { label: string; value: string; partes: { label: string; value: string }[] }) {
  return (
    <div className="surface-dark concentric rounded-2xl p-2 shadow-card">
      <div className="px-3 pb-3 pt-3">
        <span className="text-xs font-medium text-accent-bright">{label}</span>
        <span key={value} className="anim-swap num mt-1 block text-3xl font-bold leading-tight text-white">{value}</span>
      </div>
      {partes.length > 0 && (
        <div className={cn('grid border-t border-white/10 pt-1', partes.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
          {partes.map((p) => (
            <div key={p.label} className="px-3 py-2">
              <span className="block text-xs text-white/70">{p.label}</span>
              <span key={p.value} className="anim-swap num block text-base font-semibold text-white">{p.value}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Secao({ eyebrow, titulo, children }: { eyebrow: string; titulo: string; children: ReactNode }) {
  return (
    <section>
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{titulo}</h2>
      {children}
    </section>
  );
}

export function Grafico({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('rounded-2xl bg-bg-card p-4 shadow-card', className)}>{children}</div>;
}
