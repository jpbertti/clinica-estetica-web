/**
 * Esconde a UI de uma feature não incluída no plano da clínica.
 *
 * ⚠️ Só UX — NÃO é segurança. O bloqueio real precisa ser no backend
 * (RLS/RPC), ver P0.2 no FEATURES.md.
 */
import { Lock } from 'lucide-react';
import { AvisoDeFalha } from '@/components/common/LimiteDaPagina';
import { useT } from '@/i18n';
import { useFeature } from './useFeature';
import type { FeatureKey } from './catalog';

interface Props {
  feature: FeatureKey;
  children: React.ReactNode;
  /** UI alternativa quando bloqueado. `null` = não renderiza nada. */
  fallback?: React.ReactNode;
  /** Enquanto carrega o plano, o que mostrar (default: nada). */
  loadingFallback?: React.ReactNode;
}

export function FeatureGate({ feature, children, fallback, loadingFallback = null }: Props) {
  const { enabled, loading, falha, tentar } = useFeature(feature);
  if (loading) return <>{loadingFallback}</>;
  if (enabled) return <>{children}</>;
  if (fallback !== undefined) return <>{fallback}</>;
  // Plano que não carregou não é plano sem o recurso.
  if (falha) return <AvisoDeFalha erro={falha} onTentar={tentar} variant="compact" />;
  return <LockedCard />;
}

/** Card padrão de "recurso bloqueado". */
export function LockedCard() {
  const t = useT();
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-divider bg-bg-card p-5 shadow-card">
      <span className="rounded-full bg-bg p-2 text-ink-muted">
        <Lock className="h-4 w-4" />
      </span>
      <div>
        <p className="font-display font-bold text-primary">{t('recursoBloqueado.locked.title')}</p>
        <p className="mt-1 text-sm text-ink-muted">{t('recursoBloqueado.locked.body')}</p>
      </div>
    </div>
  );
}
