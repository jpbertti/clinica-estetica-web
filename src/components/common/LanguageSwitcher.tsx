import { Languages } from 'lucide-react';
import { useI18n, LANGS, useT, type Lang } from '@/i18n';

/**
 * Seletor de idioma. Aplica imediatamente (persistido em localStorage) e
 * atualiza o atributo lang do <html> para acessibilidade.
 */
export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const lang = useI18n((s) => s.lang);
  const setLang = useI18n((s) => s.setLang);
  const t = useT();

  return (
    <label className="inline-flex items-center gap-1.5" title={t('common.idioma')}>
      <Languages className="h-4 w-4 text-ink-muted" aria-hidden="true" />
      <span className="sr-only">{t('common.idioma')}</span>
      <select
        value={lang}
        onChange={(e) => setLang(e.target.value as Lang)}
        aria-label={t('common.idioma')}
        className={
          compact
            ? 'rounded-md border border-divider bg-white px-1.5 py-1 text-xs font-semibold text-primary'
            : 'rounded-lg border border-divider bg-white px-2 py-1.5 text-sm font-semibold text-primary'
        }
      >
        {LANGS.map((l) => (
          <option key={l.value} value={l.value}>
            {l.label}
          </option>
        ))}
      </select>
    </label>
  );
}
