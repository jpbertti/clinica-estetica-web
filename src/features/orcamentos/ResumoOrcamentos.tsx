// Cartão "Orçamentos em aberto" do Início do admin (11.2, PR C3): o valor dos
// orçamentos que esperam a cliente e quantos vencem em até 3 dias (âmbar
// quando há). Some sem o recurso do plano e sem orçamento em aberto, ou se der erro.
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { orcamentosRepo } from '@/repositories/orcamentos';
import { useFeature } from '@/features/flags/useFeature';
import { hojeLocal } from '@/features/financeiro/despesas';
import { moeda } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { DIAS_VENCENDO, resumoAbertos } from './conversao';

export function ResumoOrcamentos({ clinicaId }: { clinicaId: string }) {
  const t = useT();
  const navigate = useNavigate();
  const { enabled: temRecurso } = useFeature('pacotes_produtos');
  const { data, isError } = useQuery({
    queryKey: ['orcamentos', 'inicio', clinicaId],
    queryFn: async () => resumoAbertos(await orcamentosRepo.abertos(clinicaId), hojeLocal()),
  });
  if (isError || !data || (!temRecurso && data.quantidade === 0)) return null;

  const abrir = () => navigate('/admin/orcamentos');
  const alerta = data.vencendo > 0;

  return (
    <section>
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <p className="eyebrow">{t('orcamento.inicioEyebrow')}</p>
          <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('orcamento.inicioTitulo')}</h2>
        </div>
        <button type="button" onClick={abrir} className="link-action text-sm">
          {t('orcamento.inicioVer')}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={abrir}
          className="flex min-h-24 flex-col justify-between rounded-2xl bg-bg-card p-3 text-left shadow-card transition hover:bg-bg"
        >
          <span className="num truncate text-xl font-bold leading-tight text-ink">{moeda(data.valor)}</span>
          <span className="mt-1 text-xs leading-snug text-ink-muted">
            {t(data.quantidade === 1 ? 'orcamento.inicioAbertosUm' : 'orcamento.inicioAbertosN', { n: data.quantidade })}
          </span>
        </button>
        <button
          type="button"
          onClick={abrir}
          className={cn(
            'flex min-h-24 flex-col justify-between rounded-2xl p-3 text-left shadow-card transition',
            alerta ? 'bg-status-warning-light ring-1 ring-status-warning/30 hover:brightness-[.98]' : 'bg-bg-card hover:bg-bg',
          )}
        >
          <span className={cn('num text-2xl font-bold leading-tight', alerta ? 'text-status-warning' : 'text-ink')}>
            {data.vencendo}
          </span>
          <span className={cn('mt-1 text-xs leading-snug', alerta ? 'font-semibold text-status-warning' : 'text-ink-muted')}>
            {t('orcamento.inicioVencendo', { dias: DIAS_VENCENDO })}
          </span>
        </button>
      </div>
    </section>
  );
}
