// Partes puras da tela de serviços da clínica (cliente): dados da página, filtro e
// ordenação dos procedimentos, e o estado da tela num reducer.
import type { EvaluationModel, PacoteTemplateModel, ProfessionalModel, ServiceModel } from '@/types/models';
import type { HorarioClinicaRow } from '@/repositories/professionals';

export type SortBy = 'Popularidade' | 'Preço: Menor' | 'Preço: Maior' | 'A-Z';

export const SORT_OPCOES: SortBy[] = ['Popularidade', 'Preço: Menor', 'Preço: Maior', 'A-Z'];

export const SORT_KEY: Record<SortBy, string> = {
  'Popularidade': 'appCliente.svcs.sortPopular',
  'Preço: Menor': 'appCliente.svcs.sortPriceLow',
  'Preço: Maior': 'appCliente.svcs.sortPriceHigh',
  'A-Z': 'appCliente.svcs.sortAZ',
};

/** Teto do filtro de preço: no teto, o filtro não corta nada. */
export const PRECO_MAXIMO = 2000;

export type TabKey = 'procedimentos' | 'detalhes' | 'profissionais' | 'pacotes' | 'avaliacoes';

/* ------------------------------ dados da página ------------------------------ */

export interface DadosBrutos {
  srvs: ServiceModel[];
  cats: { nome: string }[];
  pkgs: PacoteTemplateModel[];
  promos: { servicoId?: string | null; pacoteId?: string | null }[];
  profs: ProfessionalModel[];
  avals: EvaluationModel[];
  hours: Record<number, HorarioClinicaRow>;
}

export interface DadosServicos {
  services: ServiceModel[];
  pacotes: PacoteTemplateModel[];
  servicoPromoIds: Set<string>;
  pacotePromoIds: Set<string>;
  profissionais: ProfessionalModel[];
  avaliacoes: EvaluationModel[];
  clinicHours: Record<number, HorarioClinicaRow>;
  /** Categorias que têm ao menos um serviço ativo, na ordem do cadastro. */
  categoriasDisponiveis: string[];
}

export const DADOS_VAZIOS: DadosServicos = {
  services: [],
  pacotes: [],
  servicoPromoIds: new Set(),
  pacotePromoIds: new Set(),
  profissionais: [],
  avaliacoes: [],
  clinicHours: {},
  categoriasDisponiveis: [],
};

export function montarDados(b: DadosBrutos | undefined): DadosServicos {
  if (!b) return DADOS_VAZIOS;
  const servicoPromoIds = new Set<string>();
  const pacotePromoIds = new Set<string>();
  b.promos.forEach((p) => {
    if (p.servicoId) servicoPromoIds.add(p.servicoId);
    if (p.pacoteId) pacotePromoIds.add(p.pacoteId);
  });
  const ativasLower = new Set(b.srvs.map((s) => s.categoriaNome?.toLowerCase()).filter(Boolean));
  return {
    services: b.srvs,
    pacotes: b.pkgs,
    servicoPromoIds,
    pacotePromoIds,
    profissionais: b.profs,
    avaliacoes: b.avals,
    clinicHours: b.hours,
    categoriasDisponiveis: b.cats.filter((c) => ativasLower.has(c.nome.toLowerCase())).map((c) => c.nome),
  };
}

/* ------------------------------ filtro e ordem ------------------------------ */

export function filtrarServicos(
  services: ServiceModel[],
  categoria: string | null,
  maxPrice: number,
  sortBy: SortBy,
): ServiceModel[] {
  let list = services.filter((s) => (categoria == null || s.categoriaNome === categoria) && s.preco <= maxPrice);
  if (sortBy === 'Preço: Menor') list = [...list].sort((a, b) => a.preco - b.preco);
  else if (sortBy === 'Preço: Maior') list = [...list].sort((a, b) => b.preco - a.preco);
  else if (sortBy === 'A-Z') list = [...list].sort((a, b) => a.nome.localeCompare(b.nome));
  return list;
}

/** O botão de filtro fica destacado quando preço ou ordem saem do padrão. */
export const filtroAvancadoAtivo = (maxPrice: number, sortBy: SortBy) =>
  maxPrice < PRECO_MAXIMO || sortBy !== 'Popularidade';

/* ------------------------------ estado da tela ------------------------------ */

export interface EstadoServicos {
  activeTab: TabKey;
  categoriaSelecionada: string | null;
  showCategoryMenu: boolean;
  showFilters: boolean;
  maxPrice: number;
  sortBy: SortBy;
  showSearch: boolean;
  searchQuery: string;
  searchResults: ServiceModel[];
  searching: boolean;
  /** Serviço destacado (e rolado até ele) na lista de procedimentos. */
  highlightedId: string | null;
}

export const estadoInicial = (categoria: string | null): EstadoServicos => ({
  activeTab: 'procedimentos',
  categoriaSelecionada: categoria,
  showCategoryMenu: false,
  showFilters: false,
  maxPrice: PRECO_MAXIMO,
  sortBy: 'Popularidade',
  showSearch: false,
  searchQuery: '',
  searchResults: [],
  searching: false,
  highlightedId: null,
});

export type AcaoServicos =
  | { type: 'aba'; aba: TabKey }
  | { type: 'alternarMenuCategoria' }
  | { type: 'fecharMenuCategoria' }
  | { type: 'escolherCategoria'; categoria: string | null }
  | { type: 'filtros'; aberto: boolean }
  | { type: 'maxPrice'; valor: number }
  | { type: 'sortBy'; valor: SortBy }
  | { type: 'limparFiltros' }
  | { type: 'alternarBusca' }
  | { type: 'digitarBusca'; q: string }
  | { type: 'buscando'; valor: boolean }
  | { type: 'resultadosBusca'; resultados: ServiceModel[] }
  /** Leva ao serviço: aba de procedimentos, na categoria dele, com destaque. Fecha a busca. */
  | { type: 'destacarServico'; servico: ServiceModel }
  /** Chegou à tela já apontando para um serviço: categoria dele e destaque, sem mexer no resto. */
  | { type: 'servicoInicial'; servico: ServiceModel };

export function servicosReducer(s: EstadoServicos, a: AcaoServicos): EstadoServicos {
  switch (a.type) {
    case 'aba':
      return { ...s, activeTab: a.aba };
    case 'alternarMenuCategoria':
      return { ...s, showCategoryMenu: !s.showCategoryMenu };
    case 'fecharMenuCategoria':
      return s.showCategoryMenu ? { ...s, showCategoryMenu: false } : s;
    case 'escolherCategoria':
      return { ...s, categoriaSelecionada: a.categoria, showCategoryMenu: false };
    case 'filtros':
      return { ...s, showFilters: a.aberto };
    case 'maxPrice':
      return { ...s, maxPrice: a.valor };
    case 'sortBy':
      return { ...s, sortBy: a.valor };
    case 'limparFiltros':
      return { ...s, maxPrice: PRECO_MAXIMO, sortBy: 'Popularidade' };
    case 'alternarBusca':
      return s.showSearch
        ? { ...s, showSearch: false, searchQuery: '', searchResults: [] }
        : { ...s, showSearch: true };
    case 'digitarBusca':
      return { ...s, searchQuery: a.q, searchResults: a.q ? s.searchResults : [] };
    case 'buscando':
      return { ...s, searching: a.valor };
    case 'resultadosBusca':
      return { ...s, searchResults: a.resultados };
    case 'destacarServico':
      return {
        ...s,
        activeTab: 'procedimentos',
        highlightedId: a.servico.id,
        categoriaSelecionada: a.servico.categoriaNome ?? null,
        showSearch: false,
        searchQuery: '',
        searchResults: [],
      };
    case 'servicoInicial':
      return { ...s, categoriaSelecionada: a.servico.categoriaNome ?? null, highlightedId: a.servico.id };
  }
}
