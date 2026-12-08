import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { clinicasRepo } from '@/repositories/clinicas';
import { useT } from '@/i18n';

/** Clínica suspensa (clinicas.ativo = false)? null enquanto carrega. */
export function useClinicaSuspensa(clinicaId: string | null | undefined): boolean | null {
  const [suspensa, setSuspensa] = useState<boolean | null>(null);

  useEffect(() => {
    if (!clinicaId) return;
    let cancelled = false;
    (async () => {
      try {
        const c = await clinicasRepo.getById(clinicaId);
        if (!cancelled) setSuspensa(c ? !c.ativo : false);
      } catch (e) {
        console.warn('useClinicaSuspensa:', e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clinicaId]);

  return suspensa;
}

interface FaixaProps {
  /** Admin vê o botão de regularizar a assinatura. */
  admin?: boolean;
}

/** Faixa vermelha: a clínica só consulta até regularizar a assinatura. */
export function FaixaClinicaSuspensa({ admin }: FaixaProps) {
  const t = useT();
  const navigate = useNavigate();
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-status-error/30 bg-status-error-light px-4 py-2 text-sm text-status-error md:px-6">
      <span className="flex min-w-0 flex-1 items-start gap-2">
        <Lock className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          <b>{t('periodoTeste.suspended')}</b> {admin ? t('periodoTeste.suspendedAdmin') : t('periodoTeste.suspendedTeam')}
        </span>
      </span>
      {admin && (
        <button
          type="button"
          className="press ml-auto inline-flex h-8 shrink-0 items-center rounded-full bg-primary px-4 text-xs font-semibold text-white hover:opacity-90"
          onClick={() => navigate('/admin/assinatura')}
        >
          {t('periodoTeste.regularize')}
        </button>
      )}
    </div>
  );
}

/** Faixa da equipe: aparece só quando a clínica ativa está suspensa. */
export function ClinicaSuspensaFaixa({ clinicaId }: { clinicaId: string }) {
  const suspensa = useClinicaSuspensa(clinicaId);
  return suspensa ? <FaixaClinicaSuspensa /> : null;
}
