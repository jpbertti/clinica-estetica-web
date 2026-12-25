/**
 * Catálogo de features liberáveis por plano.
 *
 * Fonte da verdade = `planos_assinatura.recursos_codigos` do plano da clínica (os mesmos
 * códigos de `fn_clinic_has_feature` no banco). O texto da vitrine (`recursos`) não libera
 * nada: mudar uma frase do cartão do plano não muda o que a clínica pode usar.
 *
 * O PostHog entra POR CIMA como override (ver `featureOverride` em analytics):
 *   override === true  → liga (beta/rollout)
 *   override === false → desliga (kill-switch)
 *   override undefined → decide pelo plano.
 *
 * ⚠️ Isto é só UX (esconde/mostra UI). O bloqueio real é no backend
 * (RLS/RPC) — ver P0.2 no FEATURES.md.
 */

export type FeatureKey =
  | 'nfe'
  | 'relatorios_avancados'
  | 'pacotes_produtos'
  | 'promocoes_destaque'
  | 'multi_clinica'
  | 'api_integracoes';

/** O plano inclui a feature `key`? Sem plano, ou com código que ele não tem: não. */
export function planHasFeature(codigos: readonly string[] | null | undefined, key: FeatureKey): boolean {
  return codigos?.includes(key) ?? false;
}
