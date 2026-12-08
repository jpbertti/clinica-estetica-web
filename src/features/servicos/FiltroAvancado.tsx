import { X } from 'lucide-react';
import { useT } from '@/i18n';
import { SORT_KEY, SORT_OPCOES, type SortBy } from './estadoServicos';

export function FilterModal({
  maxPrice,
  sortBy,
  onChangeMaxPrice,
  onChangeSortBy,
  onClose,
  onClear,
}: {
  maxPrice: number;
  sortBy: SortBy;
  onChangeMaxPrice: (v: number) => void;
  onChangeSortBy: (v: SortBy) => void;
  onClose: () => void;
  onClear: () => void;
}) {
  const t = useT();
  return (
    <div
      role="presentation"
      className="modal-overlay"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="modal-panel max-w-xl overflow-y-auto p-6"
      >
        <div className="flex items-center justify-between">
          <h3
            className="font-display text-2xl font-bold text-primary"
          >
            {t('appCliente.svcs.advFiltersTitle')}
          </h3>
          <button type="button" onClick={onClose}>
            <X className="h-5 w-5 text-primary" />
          </button>
        </div>

        <div className="mt-6">
          <p
            className="text-sm font-bold text-primary"
          >
            {t('appCliente.svcs.maxPrice')} R$ {maxPrice}
          </p>
          <input
            type="range"
            min={0}
            max={2000}
            step={100}
            value={maxPrice}
            onChange={(e) => onChangeMaxPrice(Number(e.target.value))}
            className="mt-2 w-full accent-accent"
          />
        </div>

        <div className="mt-6">
          <p
            className="text-sm font-bold text-primary"
          >
            {t('appCliente.svcs.sortBy')}
          </p>
          <div className="mt-3 space-y-1">
            {SORT_OPCOES.map((opt) => (
              <label key={opt} className="flex cursor-pointer items-center gap-3 py-1.5">
                <input
                  type="radio"
                  name="sort"
                  checked={sortBy === opt}
                  onChange={() => onChangeSortBy(opt)}
                  className="accent-accent"
                />
                <span className="text-sm text-primary">
                  {t(SORT_KEY[opt])}
                </span>
              </label>
            ))}
          </div>
        </div>

        <button type="button"
          onClick={onClose}
          className="inline-flex items-center justify-center mt-6 w-full rounded-xl h-12 text-base font-semibold text-white bg-primary"
        >
          {t('appCliente.svcs.applyFilters')}
        </button>
        <button type="button"
          onClick={onClear}
          className="mt-3 block w-full text-center text-sm font-bold text-status-error hover:underline"
        >
          {t('appCliente.svcs.clearFilters')}
        </button>
      </div>
    </div>
  );
}
