// Aba "Serviços": categoria, filtro avançado e a lista de procedimentos.
import { useEffect, useRef } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import type { ServiceModel } from '@/types/models';
import { cn } from '@/lib/cn';
import { COLOR_ACCENT, COLOR_PRIMARY, SHADOW_CARD } from '@/theme/tokens';
import { useT } from '@/i18n';
import { ServiceCard } from './CartoesServicos';
import type { AcaoServicos, EstadoServicos } from './estadoServicos';

export function ProcedimentosTab({
  estado,
  dispatch,
  categoriasDisponiveis,
  advancedActive,
  loading,
  servicos,
  servicoPromoIds,
  targetServiceRef,
  onAbrir,
}: {
  estado: EstadoServicos;
  dispatch: (a: AcaoServicos) => void;
  categoriasDisponiveis: string[];
  advancedActive: boolean;
  loading: boolean;
  servicos: ServiceModel[];
  servicoPromoIds: Set<string>;
  targetServiceRef: React.RefObject<HTMLButtonElement>;
  onAbrir: (s: ServiceModel) => void;
}) {
  const t = useT();
  const { categoriaSelecionada, showCategoryMenu, highlightedId } = estado;
  const categoryMenuRef = useRef<HTMLDivElement | null>(null);

  // Fecha o menu de categorias ao clicar fora dele.
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (categoryMenuRef.current && !categoryMenuRef.current.contains(e.target as Node)) {
        dispatch({ type: 'fecharMenuCategoria' });
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [dispatch]);

  return (
    <section className="px-4 py-6 md:px-6 lg:px-8 lg:py-8">
      {/* Filtros */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1" ref={categoryMenuRef}>
          <button type="button"
            onClick={() => dispatch({ type: 'alternarMenuCategoria' })}
            className="flex h-12 w-full items-center justify-between rounded-[12px] bg-bg-card px-4 text-left border border-primary/10 shadow-card"
          >
            <span
              className={cn('text-sm font-semibold', categoriaSelecionada ? 'text-primary' : 'text-ink-muted')}
            >
              {categoriaSelecionada ?? t('appCliente.svcs.allCategories')}
            </span>
            <ChevronDown className="h-4 w-4 text-primary" />
          </button>
          {showCategoryMenu && (
            <div
              className="absolute left-0 right-0 top-full z-20 mt-2 max-h-72 overflow-y-auto rounded-[12px] bg-bg-card py-2 shadow-elev"
            >
              <button type="button"
                onClick={() => dispatch({ type: 'escolherCategoria', categoria: null })}
                className="block w-full px-4 py-2 text-left text-sm font-bold hover:bg-bg text-primary"
              >
                {t('appCliente.svcs.all')}
              </button>
              {categoriasDisponiveis.map((cat) => (
                <button type="button"
                  key={cat}
                  onClick={() => dispatch({ type: 'escolherCategoria', categoria: cat })}
                  className="block w-full px-4 py-2 text-left text-sm font-semibold hover:bg-bg text-primary"
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        <button type="button"
          onClick={() => dispatch({ type: 'filtros', aberto: true })}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] transition"
          style={{
            backgroundColor: advancedActive ? COLOR_ACCENT : 'white',
            border: `1px solid ${advancedActive ? COLOR_ACCENT : `${COLOR_PRIMARY}33`}`,
            boxShadow: advancedActive
              ? `0 4px 8px ${COLOR_ACCENT}4D`
              : SHADOW_CARD,
          }}
          aria-label={t('appCliente.svcs.advFilters')}
        >
          <SlidersHorizontal
            className="h-5 w-5"
            style={{ color: advancedActive ? 'white' : COLOR_PRIMARY }}
          />
        </button>
      </div>

      {/* Service cards */}
      <div className="mt-6">
        {loading ? (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="skeleton h-24 rounded-2xl" />
            ))}
          </div>
        ) : servicos.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink/40">
            {t('appCliente.svcs.noProcedures')}
          </p>
        ) : (
          <div className="anim-stagger grid grid-cols-1 gap-3 lg:grid-cols-2">
            {servicos.map((s) => (
              <ServiceCard
                key={s.id}
                service={s}
                ref={highlightedId === s.id ? targetServiceRef : undefined}
                isVinculadoPromocao={servicoPromoIds.has(s.id)}
                highlighted={highlightedId === s.id}
                onClick={() => onAbrir(s)}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
