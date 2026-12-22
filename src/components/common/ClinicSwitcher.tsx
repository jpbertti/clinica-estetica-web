import { useEffect, useRef, useState } from 'react';
import { Building2, Check, ChevronDown } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { VIDRO_CELULAR } from '@/components/layouts/nav/vidro';

interface Props {
  /** Quando true, oculta o nome em telas pequenas (usado no shell mobile). */
  compact?: boolean;
}

/**
 * Dropdown de troca de clínica ativa para admin/profissional multi-clínica.
 * Com apenas 1 clínica vinculada não renderiza nada.
 */
export function ClinicSwitcher({ compact }: Props) {
  const t = useT();
  const clinicas = useAuth((s) => s.clinicasAcessiveis);
  const ativaId = useAuth((s) => s.clinicaAtivaId);
  const setAtiva = useAuth((s) => s.setClinicaAtiva);

  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  if (!clinicas || clinicas.length === 0) return null;
  const ativa = clinicas.find((c) => c.clinicaId === ativaId) ?? clinicas[0];

  // Com uma clínica só não há o que trocar: o nome já aparece no cabeçalho/menu.
  if (clinicas.length === 1) return null;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'inline-flex max-w-[220px] items-center gap-2 rounded-full border border-divider bg-bg-card px-3 py-1.5 text-sm shadow-card transition',
          'cursor-pointer hover:bg-bg',
          VIDRO_CELULAR,
        )}
        title={ativa.nome}
      >
        <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-soft-green">
          {ativa.logoUrl ? (
            <img loading="eager" src={ativa.logoUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <Building2 className="h-3.5 w-3.5 text-primary" />
          )}
        </span>
        <span
          className={cn(
            'min-w-0 truncate font-semibold text-primary',
            compact && 'hidden lg:inline'
          )}
        >
          {ativa.nome}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" />
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-1 w-64 overflow-hidden rounded-lg border border-divider bg-bg-card py-1 shadow-elev">
          <p className="px-3 py-2 text-xs font-semibold text-ink-muted">
            {t('trocarClinica.switch')}
          </p>
          {clinicas.map((c) => {
            const selected = c.clinicaId === ativaId;
            return (
              <button type="button"
                key={c.clinicaId}
                onClick={() => {
                  setAtiva(c.clinicaId);
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-center gap-3 px-3 py-2 text-left text-sm transition',
                  selected ? 'bg-primary-50 text-primary' : 'text-ink hover:bg-bg'
                )}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-soft-green">
                  {c.logoUrl ? (
                    <img loading="eager" src={c.logoUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Building2 className="h-3.5 w-3.5 text-primary" />
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold">{c.nome}</span>
                <span className="eyebrow-sm shrink-0">
                  {c.papel}
                </span>
                {selected && <Check className="h-4 w-4 shrink-0 text-primary" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
