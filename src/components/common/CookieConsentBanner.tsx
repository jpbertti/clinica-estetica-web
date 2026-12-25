import { useCallback, useRef, useState } from 'react';
import { Cookie } from 'lucide-react';
import { getCookieConsent, enableAnalytics, disableAnalytics } from '@/lib/analytics';
import { useT } from '@/i18n';

/**
 * Banner de consentimento de cookies (LGPD). Aparece enquanto não houver decisão.
 * No celular é compacto (texto curto, sem ícone, botões ao lado) e fica acima da
 * barra de baixo (item 10.30: antes cobria cerca de 25% da tela).
 * A altura vai para `--aviso-cookies-h`: a barra de ação e o fim da página sobem junto,
 * para nenhum botão ficar por baixo do aviso.
 * O analytics (PostHog) só é ativado após "Aceitar" — nenhum cookie de análise é
 * criado antes disso.
 */
export function CookieConsentBanner() {
  const t = useT();
  const [decided, setDecided] = useState<boolean>(() => getCookieConsent() !== null);

  const obs = useRef<ResizeObserver | null>(null);
  const medir = useCallback((el: HTMLElement | null) => {
    const root = document.documentElement;
    obs.current?.disconnect();
    obs.current = null;
    if (!el) {
      root.style.removeProperty('--aviso-cookies-h');
      return;
    }
    const publicar = () => root.style.setProperty('--aviso-cookies-h', `${el.offsetHeight}px`);
    publicar();
    if (typeof ResizeObserver !== 'undefined') {
      obs.current = new ResizeObserver(publicar);
      obs.current.observe(el);
    }
  }, []);

  if (decided) return null;

  const aceitar = () => {
    enableAnalytics();
    setDecided(true);
  };
  const recusar = () => {
    disableAnalytics();
    setDecided(true);
  };

  return (
    <section
      ref={medir}
      aria-label={t('cookies.region')}
      // Acima da barra de baixo (celular), sem cobrir a navegação.
      style={{ bottom: 'var(--bottom-nav-h, 0px)' }}
      // A faixa ao redor do cartão deixa o toque passar; abaixo dos diálogos (z-50).
      className="pointer-events-none fixed inset-x-0 z-40 p-2 sm:p-4"
    >
      <div className="pointer-events-auto mx-auto flex max-w-3xl items-center gap-3 rounded-2xl border border-divider bg-bg-card p-3 shadow-elev sm:p-4">
        {/* Celular: sem o ícone, para o aviso ocupar pouco da tela. */}
        <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary sm:flex">
          <Cookie className="h-5 w-5" />
        </span>
        <div data-linha className="flex flex-1 flex-row flex-wrap items-center gap-x-3 gap-y-2">
          <p className="min-w-0 flex-1 basis-40 text-xs text-ink sm:basis-64 sm:text-sm">
            <span className="sm:hidden">{t('cookies.textCurto')}</span>
            <span className="hidden sm:inline">{t('cookies.text')}</span>{' '}
            <a href="/privacidade" className="font-semibold text-primary hover:underline">
              {t('cookies.policy')}
            </a>
            .
          </p>
          <div className="ml-auto flex shrink-0 gap-1 sm:gap-2">
            <button type="button"
              onClick={recusar}
              className="rounded-lg px-3 py-2 text-sm font-bold text-accent transition hover:bg-accent/10 sm:px-4 sm:py-3"
            >
              {t('cookies.decline')}
            </button>
            <button type="button"
              onClick={aceitar}
              className="rounded-lg bg-primary px-3 py-2 text-sm font-bold text-white transition hover:opacity-90 sm:px-4 sm:py-3"
            >
              {t('cookies.accept')}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
