import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Sparkles } from 'lucide-react';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import type { AssinaturaModel } from '@/types/models';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { FaixaClinicaSuspensa, useClinicaSuspensa } from './ClinicaSuspensaFaixa';

interface Props {
  clinicaId: string;
}

/**
 * Banner exibido no topo do AdminShell quando a clínica está em trial ou
 * inadimplente. Mostra dias restantes e CTA pra upgrade. Some quando a
 * assinatura está com status 'ativa'.
 */
export function TrialBanner({ clinicaId }: Props) {
  const t = useT();
  const navigate = useNavigate();
  const [assinatura, setAssinatura] = useState<AssinaturaModel | null>(null);
  const suspensa = useClinicaSuspensa(clinicaId);

  useEffect(() => {
    if (!clinicaId) return;
    let cancelled = false;
    (async () => {
      try {
        const a = await subscriptionsRepo.getByClinica(clinicaId);
        if (!cancelled) setAssinatura(a);
      } catch (e) {
        console.warn('TrialBanner:', e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clinicaId]);

  // Suspensa: só consulta até regularizar (o banco bloqueia cadastrar e alterar).
  if (suspensa) return <FaixaClinicaSuspensa admin />;
  if (!assinatura) return null;
  if (assinatura.status === 'ativa') return null;

  if (assinatura.status === 'trial' && assinatura.trialAte) {
    const ms = new Date(assinatura.trialAte).getTime() - Date.now();
    const dias = Math.max(0, Math.ceil(ms / (1000 * 60 * 60 * 24)));
    return (
      <div
        className={cn(
          'flex flex-wrap items-center gap-2 border-b px-4 py-2 text-sm md:px-6',
          dias <= 3
            ? 'border-status-warning/30 bg-status-warning-light text-status-warning'
            : 'border-accent/30 bg-accent/10 text-primary'
        )}
      >
        <Sparkles className="h-4 w-4 shrink-0" />
        <span>
          <b>{dias === 0 ? t('periodoTeste.expiresToday') : `${t('periodoTeste.trialPrefix')}${dias} ${dias === 1 ? t('periodoTeste.dayLeft') : t('periodoTeste.daysLeft')}`}</b>
          {assinatura.planoNome && <> · {t('periodoTeste.planLabel')} {assinatura.planoNome}</>}
        </span>
        <button
          type="button"
          className="press ml-auto inline-flex h-8 shrink-0 items-center rounded-full bg-primary px-4 text-xs font-semibold text-white hover:opacity-90"
          onClick={() => navigate('/admin/assinatura/planos')}
        >
          {t('periodoTeste.upgrade')}
        </button>
      </div>
    );
  }

  if (assinatura.status === 'inadimplente' || assinatura.status === 'expirada') {
    return (
      <div className="flex flex-wrap items-center gap-2 border-b border-status-error/30 bg-status-error-light px-4 py-2 text-sm text-status-error md:px-6">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>
          <b>
            {assinatura.status === 'expirada' ? t('periodoTeste.expired') : t('periodoTeste.pastDue')}
          </b>{' '}
          {t('periodoTeste.limited')}
        </span>
        <button
          type="button"
          className="press ml-auto inline-flex h-8 shrink-0 items-center rounded-full bg-primary px-4 text-xs font-semibold text-white hover:opacity-90"
          onClick={() => navigate('/admin/assinatura')}
        >
          {t('periodoTeste.regularize')}
        </button>
      </div>
    );
  }

  if (assinatura.status === 'cancelada') {
    return (
      <div className="flex flex-wrap items-center gap-2 border-b border-status-warning/30 bg-status-warning-light px-4 py-2 text-sm text-status-warning md:px-6">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>
          <b>{t('periodoTeste.cancelled')}</b>{t('periodoTeste.cancelledBody')}
        </span>
      </div>
    );
  }

  return null;
}
