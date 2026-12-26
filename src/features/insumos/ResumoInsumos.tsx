// Cartão "Estoque de insumos" do Início do admin (item 11.4): quantos insumos
// estão com estoque baixo (ou em falta) e quantos lotes vencem em até 30 dias
// ou já venceram (âmbar quando há). Some sem insumo cadastrado ou se der erro.
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { DIAS_VENCENDO, resumoAlertas } from './insumos';
import { consultaInsumos } from '@/features/painel/consultas';

export function ResumoInsumos({ clinicaId }: { clinicaId: string }) {
  const t = useT();
  const navigate = useNavigate();
  const { data, isError } = useQuery({ ...consultaInsumos(clinicaId), ...DE_APOIO });
  if (isError || !data) return null;
  const r = resumoAlertas(data);
  if (r.insumos === 0) return null;

  const abrir = () => navigate('/admin/insumos');
  const cartoes = [
    { n: r.baixo, texto: t(r.baixo === 1 ? 'insumos.inicio.baixoUm' : 'insumos.inicio.baixoN') },
    { n: r.lotes, texto: t(r.lotes === 1 ? 'insumos.inicio.lotesUm' : 'insumos.inicio.lotesN', { dias: DIAS_VENCENDO }) },
  ];

  return (
    <section>
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <p className="eyebrow">{t('insumos.inicio.eyebrow')}</p>
          <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('insumos.inicio.titulo')}</h2>
        </div>
        <button type="button" onClick={abrir} className="link-action text-sm">
          {t('insumos.inicio.ver')}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {cartoes.map((c) => {
          const alerta = c.n > 0;
          return (
            <button
              key={c.texto}
              type="button"
              onClick={abrir}
              className={cn(
                'flex min-h-24 flex-col justify-between rounded-2xl p-3 text-left shadow-card transition',
                alerta ? 'bg-status-warning-light ring-1 ring-status-warning/30 hover:brightness-[.98]' : 'bg-bg-card hover:bg-bg',
              )}
            >
              <span className={cn('num text-2xl font-bold leading-tight', alerta ? 'text-status-warning' : 'text-ink')}>{c.n}</span>
              <span className={cn('mt-1 text-xs leading-snug', alerta ? 'font-semibold text-status-warning' : 'text-ink-muted')}>
                {c.texto}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
