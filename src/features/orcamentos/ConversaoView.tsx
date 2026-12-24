// Relatório "Conversão de orçamentos" (11.2, PR C3): dos orçamentos enviados
// no período, quantos a cliente aprovou, o valor aprovado, como terminaram
// os outros e a conversão de cada profissional.
import { EmptyState } from '@/components/common/EmptyState';
import { Destaque, Secao, Taxa } from '@/features/relatorios/RelatorioUI';
import { moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import type { ResumoConversao } from './conversao';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Orcamentos = iconeSistema('orcamentos');

const pct = (n: number, total: number) => (total > 0 ? (n / total) * 100 : 0);

export function ConversaoView({ resumo }: { resumo: ResumoConversao | null }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  if (!resumo || resumo.enviados === 0) return <EmptyState icon={<Orcamentos />} title={t('orcamento.conv.vazio')} />;
  const total = resumo.enviados;
  const de = (n: number) => t('orcamento.conv.deTotal', { n, total });

  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={t('orcamento.conv.taxa')}
        value={`${resumo.taxa.toLocaleString(lang, { maximumFractionDigits: 1 })}%`}
        partes={[
          { label: t('orcamento.conv.enviados'), value: String(resumo.enviados) },
          { label: t('orcamento.conv.aprovados'), value: String(resumo.aprovados) },
          { label: t('orcamento.conv.valorAprovado'), value: moeda(resumo.valorAprovado) },
        ]}
      />

      <Secao eyebrow={t('orcamento.conv.comoEyebrow')} titulo={t('orcamento.conv.comoTitulo')}>
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
          <Taxa nome={t('orcamento.conv.aprovados')} detalhe={de(resumo.aprovados)} pct={pct(resumo.aprovados, total)} cor="bg-status-success" />
          <Taxa nome={t('orcamento.conv.recusados')} detalhe={de(resumo.recusados)} pct={pct(resumo.recusados, total)} cor="bg-status-error" />
          <Taxa nome={t('orcamento.conv.vencidos')} detalhe={de(resumo.vencidos)} pct={pct(resumo.vencidos, total)} cor="bg-status-warning" />
          <Taxa nome={t('orcamento.conv.emAberto')} detalhe={de(resumo.emAberto)} pct={pct(resumo.emAberto, total)} cor="bg-accent" />
        </ul>
        <p className="mt-2 text-sm text-ink-muted">
          {t('orcamento.conv.nota', { valor: moeda(resumo.valorEnviado) })}
          {resumo.cancelados > 0 && ` ${t(resumo.cancelados === 1 ? 'orcamento.conv.canceladoUm' : 'orcamento.conv.canceladosN', { n: resumo.cancelados })}`}
        </p>
      </Secao>

      <Secao eyebrow={t('orcamento.conv.porProfEyebrow')} titulo={t('orcamento.conv.porProfTitulo')}>
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
          {resumo.porProfissional.map((p) => (
            <Taxa
              key={p.id ?? '-'}
              nome={p.nome ?? t('orcamento.conv.semProfissional')}
              detalhe={t('orcamento.conv.linhaProf', { n: p.aprovados, total: p.enviados, valor: moeda(p.valorAprovado) })}
              pct={p.taxa}
              cor="bg-primary"
            />
          ))}
        </ul>
      </Secao>
    </div>
  );
}
