// Cartão "Retornos" do Início do admin: retornos atrasados (âmbar quando há) e
// clientes sumidas há 60 dias, com o atalho para a página. Some se der erro.
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { retornosRepo } from '@/repositories/retornos';
import { hojeLocal } from '@/features/financeiro/despesas';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

export function ResumoRetornos({ clinicaId }: { clinicaId: string }) {
  const t = useT();
  const navigate = useNavigate();
  const { data, isError } = useQuery({
    queryKey: ['retornos', 'inicio', clinicaId],
    queryFn: () => retornosRepo.resumoInicio(clinicaId, hojeLocal().slice(0, 7)),
  });
  if (isError || !data) return null;

  const tile = (valor: number, rotulo: string, alerta: boolean, aba?: 'sumidas') => (
    <button
      type="button"
      onClick={() => navigate(aba ? '/admin/retornos?aba=sumidas' : '/admin/retornos')}
      className={cn(
        'flex min-h-24 flex-col justify-between rounded-2xl p-3 text-left shadow-card transition',
        alerta ? 'bg-status-warning-light ring-1 ring-status-warning/30 hover:brightness-[.98]' : 'bg-bg-card hover:bg-bg',
      )}
    >
      <span className={cn('num text-2xl font-bold leading-tight', alerta ? 'text-status-warning' : 'text-ink')}>{valor}</span>
      <span className={cn('mt-1 text-xs leading-snug', alerta ? 'font-semibold text-status-warning' : 'text-ink-muted')}>{rotulo}</span>
    </button>
  );

  return (
    <section>
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <p className="eyebrow">{t('retornos.inicioEyebrow')}</p>
          <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('retornos.titulo')}</h2>
        </div>
        <button type="button" onClick={() => navigate('/admin/retornos')} className="link-action text-sm">
          {t('retornos.verRetornos')}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {tile(data.atrasados, t('retornos.inicioAtrasados'), data.atrasados > 0)}
        {tile(data.sumidas, t('retornos.inicioSumidas'), false, 'sumidas')}
      </div>
    </section>
  );
}
