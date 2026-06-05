import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Cookie } from 'lucide-react';
import { getCookieConsent, enableAnalytics, disableAnalytics } from '@/lib/analytics';

/**
 * Banner de consentimento de cookies (LGPD). Aparece enquanto não houver decisão.
 * O analytics (PostHog) só é ativado após "Aceitar" — nenhum cookie de análise é
 * criado antes disso.
 */
export function CookieConsentBanner() {
  const [decided, setDecided] = useState<boolean>(() => getCookieConsent() !== null);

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
    <div className="fixed inset-x-0 bottom-0 z-[60] p-3 sm:p-4">
      <div className="mx-auto flex max-w-3xl flex-col gap-3 rounded-2xl border border-divider bg-white p-4 shadow-elev sm:flex-row sm:items-center">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Cookie className="h-5 w-5" />
        </span>
        <p className="flex-1 text-sm text-ink">
          Usamos cookies para melhorar sua experiência e entender o uso do app. Você pode aceitar
          ou recusar os cookies de análise. Saiba mais na{' '}
          <Link to="/privacidade" className="font-semibold text-primary hover:underline">
            Política de Privacidade
          </Link>
          .
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            onClick={recusar}
            className="rounded-lg px-4 py-2.5 text-sm font-bold text-accent transition hover:bg-accent/10"
          >
            Recusar
          </button>
          <button
            onClick={aceitar}
            className="rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-white transition hover:opacity-90"
          >
            Aceitar
          </button>
        </div>
      </div>
    </div>
  );
}
