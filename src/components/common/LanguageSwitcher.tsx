import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useI18n, LANGS, useT, type Lang } from '@/i18n';
import { cn } from '@/lib/cn';

/** Código curto exibido por idioma. */
const CODE: Record<Lang, string> = { 'pt-BR': 'BR', 'en-US': 'EN' };

/** Bandeira (SVG inline) do idioma — BR (Brasil) ou EN (EUA). */
function FlagIcon({ lang, className, cover = false }: { lang: Lang; className?: string; cover?: boolean }) {
  // `cover` faz a bandeira preencher um container (ex.: círculo), sem letterbox.
  const par = cover ? 'xMidYMid slice' : undefined;
  if (lang === 'en-US') {
    const stripeH = 20 / 13;
    return (
      <svg viewBox="0 0 28 20" preserveAspectRatio={par} className={className} aria-hidden="true">
        <rect width="28" height="20" fill="#fff" />
        {Array.from({ length: 7 }).map((_, i) => (
          <rect key={i} y={i * 2 * stripeH} width="28" height={stripeH} fill="#B22234" />
        ))}
        <rect width="12" height={7 * stripeH} fill="#3C3B6E" />
      </svg>
    );
  }
  // pt-BR
  return (
    <svg viewBox="0 0 28 20" preserveAspectRatio={par} className={className} aria-hidden="true">
      <rect width="28" height="20" fill="#009B3A" />
      <path d="M14 2.5 L25.5 10 L14 17.5 L2.5 10 Z" fill="#FFDF00" />
      <circle cx="14" cy="10" r="3.8" fill="#002776" />
    </svg>
  );
}

/**
 * Seletor de idioma com bandeira + código (BR/EN) dentro do próprio botão.
 * Dropdown custom (o <select> nativo não renderiza SVG). Aplica imediatamente
 * (persistido em localStorage) e atualiza o atributo lang do <html>.
 */
export function LanguageSwitcher({ compact = false, round = false }: { compact?: boolean; round?: boolean }) {
  const lang = useI18n((s) => s.lang);
  const setLang = useI18n((s) => s.setLang);
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  // Variante redonda: só a bandeira, em botão circular (usada na landing).
  if (round) {
    return (
      <div className="relative" ref={ref}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={t('common.idioma')}
          title={t('common.idioma')}
          aria-haspopup="listbox"
          aria-expanded={open}
          className="inline-flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border border-divider bg-bg-card shadow-elev transition hover:scale-105"
        >
          <FlagIcon lang={lang} cover className="h-full w-full" />
        </button>

        {open && (
          <div
            role="listbox"
            className="absolute bottom-full right-0 z-40 mb-2 flex flex-col items-center gap-2"
          >
            {LANGS.map((l) => (
              <button
                key={l.value}
                type="button"
                role="option"
                aria-selected={l.value === lang}
                aria-label={CODE[l.value]}
                onClick={() => {
                  setLang(l.value);
                  setOpen(false);
                }}
                className={cn(
                  'inline-flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border bg-bg-card shadow-elev transition hover:scale-105',
                  l.value === lang ? 'border-primary ring-2 ring-primary' : 'border-divider',
                )}
              >
                <FlagIcon lang={l.value} cover className="h-full w-full" />
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t('common.idioma')}
        title={t('common.idioma')}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-lg border border-divider bg-bg-card font-semibold text-primary transition hover:bg-bg',
          compact ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm',
        )}
      >
        <FlagIcon lang={lang} className="h-4 w-[22px] shrink-0 rounded-[2px] ring-1 ring-black/5" />
        <span>{CODE[lang]}</span>
        <ChevronDown className={cn('h-3.5 w-3.5 text-ink-muted transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute right-0 top-full z-40 mt-1 min-w-[100px] overflow-hidden rounded-lg border border-divider bg-bg-card py-1 shadow-elev"
        >
          {LANGS.map((l) => (
            <button
              key={l.value}
              type="button"
              role="option"
              aria-selected={l.value === lang}
              onClick={() => {
                setLang(l.value);
                setOpen(false);
              }}
              className={cn(
                'flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-bg',
                l.value === lang ? 'font-bold text-primary' : 'text-ink',
              )}
            >
              <FlagIcon lang={l.value} className="h-4 w-[22px] shrink-0 rounded-[2px] ring-1 ring-black/5" />
              <span>{CODE[l.value]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
