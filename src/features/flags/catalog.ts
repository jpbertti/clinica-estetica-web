/**
 * Catálogo de features liberáveis por plano.
 *
 * Fonte da verdade = o array `recursos` do plano da clínica (tabela
 * `planos_assinatura.recursos`), que hoje guarda rótulos legíveis usados nos
 * cards de plano (ex.: "Relatórios avançados"). Para ter chaves *estáveis* no
 * código sem precisar de migração, cada feature declara `match`: se algum token
 * normalizado aparecer nos `recursos` do plano, a feature está incluída.
 *
 * O PostHog entra POR CIMA como override (ver `featureOverride` em analytics):
 *   override === true  → liga (beta/rollout)
 *   override === false → desliga (kill-switch)
 *   override undefined → decide pelo plano (esta lista).
 *
 * ⚠️ Isto é só UX (esconde/mostra UI). O bloqueio real é no backend
 * (RLS/RPC) — ver P0.2 no FEATURES.md.
 */

export type FeatureKey =
  | 'relatorios_avancados'
  | 'pacotes_produtos'
  | 'promocoes_destaque'
  | 'multi_clinica'
  | 'api_integracoes';

export interface FeatureDef {
  key: FeatureKey;
  /** Rótulo de debug (não exibido ao usuário; a UI usa i18n). */
  label: string;
  /** Tokens normalizados — se algum estiver nos `recursos`, libera. */
  match: string[];
}

/** "Tudo do Pro" no plano Empresarial herda as features do Pro. */
const INHERITS_PRO = 'tudo do pro';

export const FEATURES: Record<FeatureKey, FeatureDef> = {
  relatorios_avancados: {
    key: 'relatorios_avancados',
    label: 'Relatórios avançados',
    match: ['relatorios avancados', INHERITS_PRO],
  },
  pacotes_produtos: {
    key: 'pacotes_produtos',
    label: 'Pacotes e produtos',
    match: ['pacotes e produtos', 'pacotes', INHERITS_PRO],
  },
  promocoes_destaque: {
    key: 'promocoes_destaque',
    label: 'Promoções em destaque',
    match: ['promocoes em destaque', 'promocoes', INHERITS_PRO],
  },
  multi_clinica: {
    key: 'multi_clinica',
    label: 'Multi-clínica',
    match: ['multi-clinica', 'multi clinica'],
  },
  api_integracoes: {
    key: 'api_integracoes',
    label: 'API e integrações',
    match: ['api'],
  },
};

/** lowercase + remove acentos, pra casar tokens de forma tolerante. */
function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/** Token universal: planos com "acesso a todos os recursos" liberam tudo. */
const ALL_ACCESS = 'acesso a todos os recursos';

/** A lista de `recursos` do plano inclui a feature `key`? */
export function planHasFeature(recursos: string[] | null | undefined, key: FeatureKey): boolean {
  if (!recursos || recursos.length === 0) return false;
  const haystack = recursos.map(normalize);
  if (haystack.some((r) => r.includes(ALL_ACCESS))) return true;
  const def = FEATURES[key];
  return def.match.some((m) => haystack.some((r) => r.includes(normalize(m))));
}
