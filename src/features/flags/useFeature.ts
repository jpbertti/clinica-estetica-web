/**
 * Gating de features por plano (com override do PostHog por cima).
 *
 * Regra final de `enabled`:
 *   override do PostHog (true/false)  →  vence
 *   senão                             →  o plano da clínica inclui a feature?
 */
import { useCallback, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { useAuth } from '@/stores/auth';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import { featureOverride, onFeatureFlags } from '@/lib/analytics';
import { planHasFeature, type FeatureKey } from './catalog';

/** Plano efetivo (nome + códigos dos recursos) da clínica ativa. */
export function useActivePlan() {
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  return useQuery({
    ...DE_APOIO,
    queryKey: ['active-plan', clinicaAtivaId],
    queryFn: () => subscriptionsRepo.getPlanByClinica(clinicaAtivaId as string),
    enabled: !!clinicaAtivaId,
    staleTime: 5 * 60 * 1000,
  });
}

export interface FeatureState {
  /** A feature está habilitada para a clínica ativa? */
  enabled: boolean;
  /** Ainda carregando o plano. */
  loading: boolean;
  /** O plano não pôde ser lido: não dá para dizer que o recurso está bloqueado. */
  falha: unknown;
  /** Lê o plano de novo. */
  tentar: () => void;
  /** Nome do plano atual (pra mensagens de upgrade). */
  planoNome?: string;
}

export function useFeature(key: FeatureKey): FeatureState {
  const { data: plano, isLoading, error, refetch } = useActivePlan();

  // Re-renderiza quando as flags do PostHog terminam de carregar (async).
  const [, force] = useState(0);
  useEffect(() => onFeatureFlags(() => force((n) => n + 1)), []);

  const override = featureOverride(key);
  const fromPlan = planHasFeature(plano?.recursosCodigos, key);
  const enabled = override ?? fromPlan;

  const falha = override === undefined && plano === undefined ? error : null;
  const tentar = useCallback(() => void refetch(), [refetch]);

  return { enabled, loading: isLoading, falha, tentar, planoNome: plano?.nome };
}
