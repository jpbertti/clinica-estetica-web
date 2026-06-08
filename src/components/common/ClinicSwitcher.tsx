import { useEffect, useRef, useState } from 'react';
import { Building2, Check, ChevronDown } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

interface Props {
  /** Quando true, oculta o nome em telas pequenas (usado no shell mobile). */
  compact?: boolean;
}

/**
 * Dropdown de troca de clínica ativa para admin/profissional multi-clínica.
 * Se o usuário tem apenas 1 clínica vinculada, renderiza um chip estático.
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

  const single = clinicas.length === 1;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => !single && setOpen((v) => !v)}
        disabled={single}
        className={cn(
          'inline-flex max-w-[220px] items-center gap-2 rounded-full border border-divider bg-white px-3 py-1.5 text-sm shadow-card transition',
          !single && 'hover:bg-bg cursor-pointer'
        )}
        title={ativa.nome}
      >
        <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-soft-green">
          {ativa.logoUrl ? (
            <img src={ativa.logoUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <Building2 className="h-3.5 w-3.5 text-primary" />
          )}
        </span>
        <span
          className={cn(
            'min-w-0 truncate font-semibold text-primary',
            compact && 'hidden sm:inline'
          )}
        >
          {ativa.nome}
        </span>
        {!single && <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" />}
      </button>

      {open && !single && (
        <div className="absolute right-0 z-40 mt-1 w-64 overflow-hidden rounded-lg border border-divider bg-white py-1 shadow-elev">
          <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-ink-muted">
            {t('cs.switch')}
          </p>
          {clinicas.map((c) => {
            const selected = c.clinicaId === ativaId;
            return (
              <button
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
                    <img src={c.logoUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Building2 className="h-3.5 w-3.5 text-primary" />
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold">{c.nome}</span>
                <span className="shrink-0 text-[10px] font-bold uppercase tracking-widest text-accent">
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
