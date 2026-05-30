import { useEffect, useState } from 'react';
import { AlertTriangle, Sparkles } from 'lucide-react';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import type { AssinaturaModel } from '@/types/models';
import { cn } from '@/lib/cn';

interface Props {
  clinicaId: string;
}

/**
 * Banner exibido no topo do AdminShell quando a clínica está em trial ou
 * inadimplente. Mostra dias restantes e CTA pra upgrade. Some quando a
 * assinatura está com status 'ativa'.
 */
export function TrialBanner({ clinicaId }: Props) {
  const [assinatura, setAssinatura] = useState<AssinaturaModel | null>(null);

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
          <b>{dias === 0 ? 'Trial expira hoje' : `Trial: ${dias} ${dias === 1 ? 'dia restante' : 'dias restantes'}`}</b>
          {assinatura.planoNome && <> · plano {assinatura.planoNome}</>}
        </span>
        <button
          type="button"
          className="ml-auto rounded-full bg-primary px-3 py-1 text-xs font-bold uppercase tracking-widest text-white hover:opacity-90"
          onClick={() => {
            // Por enquanto só toast — upgrade real entra com integração de gateway.
            alert('Em breve: upgrade direto pelo painel. Por enquanto entre em contato com o suporte.');
          }}
        >
          Fazer upgrade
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
            {assinatura.status === 'expirada'
              ? 'Sua assinatura expirou.'
              : 'Falha no pagamento — sua assinatura está pendente.'}
          </b>{' '}
          Algumas funcionalidades podem estar limitadas.
        </span>
      </div>
    );
  }

  if (assinatura.status === 'cancelada') {
    return (
      <div className="flex flex-wrap items-center gap-2 border-b border-status-warning/30 bg-status-warning-light px-4 py-2 text-sm text-status-warning md:px-6">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>
          <b>Assinatura cancelada.</b> Sua clínica permanecerá ativa até o fim do ciclo
          pago.
        </span>
      </div>
    );
  }

  return null;
}
