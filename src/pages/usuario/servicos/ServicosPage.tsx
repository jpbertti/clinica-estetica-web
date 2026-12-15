// Tela de serviços da clínica (cliente). Dados e estado em useServicosPage; cada aba
// é um componente em features/servicos. Aqui só o topo (busca), a foto e as abas.
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { MapPin, Search, Sparkles, X } from 'lucide-react';
import { useAppConfig } from '@/stores/appConfig';
import { useClinicSelection } from '@/stores/clinicSelection';
import { PageHeader } from '@/components/common/PageHeader';
import { useT } from '@/i18n';
import { useServicosPage } from '@/features/servicos/useServicosPage';
import { TabItem } from '@/features/servicos/CartoesServicos';
import { ProcedimentosTab } from '@/features/servicos/ProcedimentosTab';
import { DetalhesTab } from '@/features/servicos/DetalhesTab';
import { ProfissionaisTab } from '@/features/servicos/ProfissionaisTab';
import { PacotesTab } from '@/features/servicos/PacotesTab';
import { AvaliacoesTab } from '@/features/servicos/AvaliacoesTab';
import { NotaClinica } from '@/features/servicos/NotaClinica';
import { SearchResults } from '@/features/servicos/BuscaServicos';
import { FilterModal } from '@/features/servicos/FiltroAvancado';

export default function ServicosPage() {
  const navigate = useNavigate();
  const t = useT();
  const location = useLocation();
  const initialState = (location.state as { initialCategory?: string; initialServiceId?: string }) ?? {};

  const { logoUrl, endereco, nomeComercial } = useAppConfig();
  const clinicaId = useClinicSelection((s) => s.id);
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';

  const { dados, loading, resumo, estado, dispatch, servicosFiltrados, advancedActive, onSearchChange } = useServicosPage({
    clinicaId,
    initialCategory: initialState.initialCategory,
    initialServiceId: initialState.initialServiceId,
  });
  const { showSearch, searchQuery, searchResults, searching, activeTab, highlightedId, showFilters } = estado;
  const setActiveTab = (aba: typeof activeTab) => dispatch({ type: 'aba', aba });
  const toggleSearch = () => dispatch({ type: 'alternarBusca' });

  // Rola até o serviço destacado depois de carregar.
  const targetServiceRef = useRef<HTMLButtonElement>(null);
  const abasRef = useRef<HTMLDivElement>(null);
  // A nota no topo leva à aba de avaliações, com as abas no alto da tela.
  const abrirAvaliacoes = () => {
    setActiveTab('avaliacoes');
    abasRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  useEffect(() => {
    if (!loading && highlightedId && targetServiceRef.current) {
      targetServiceRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [loading, highlightedId]);

  return (
    <div className="-mx-4 -mt-6 md:-mx-6 lg:-mx-8 bg-bg">
      <div className="mx-auto max-w-6xl">
        {/* Header */}
        <div className="bg-bg">
          <div className="gutter flex items-center gap-3 pt-6 pb-4">
            {!showSearch ? (
              <PageHeader
                back={() => navigate('/clinicas')}
                title={nomeComercial || t('navegacao.servicos')}
                className="mb-0 flex-1 border-0 pb-0"
                actions={
                  <button type="button" onClick={toggleSearch} className="icon-btn press -mr-2" aria-label={t('appCliente.svcs.search')}>
                    <Search className="h-5 w-5" />
                  </button>
                }
              />
            ) : (
              <div className="input-shell flex-1">
                <Search className="h-4 w-4" />
                <input
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={t('appCliente.svcs.searchPlaceholder')}
                />
                <button type="button" onClick={toggleSearch} aria-label={t('appCliente.svcs.closeSearch')}>
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Search inline results */}
          {showSearch && searchQuery.length > 0 && (
            <div className="px-4 pb-4 md:px-6 lg:px-8">
              <SearchResults
                results={searchResults}
                searching={searching}
                onSelect={(s) => dispatch({ type: 'destacarServico', servico: s })}
              />
            </div>
          )}

          <div className="mx-4 md:mx-6 lg:mx-8 border-b border-accent/20" />
        </div>

        {/* Hero image — foto da clínica */}
        <div className="p-4 md:p-6 lg:p-8">
          {logoUrl ? (
            <div
              className="relative h-[180px] w-full overflow-hidden rounded-[20px] bg-cover bg-center shadow-card md:h-[220px] lg:h-[280px] border border-accent/10"
              style={{ backgroundImage: `url('${logoUrl}')` }}
            >
              <div className="absolute inset-0 bg-gradient-to-t from-black/15 via-transparent to-transparent" />
            </div>
          ) : (
            <div className="flex h-[180px] w-full items-center justify-center rounded-[20px] border border-accent/10 bg-accent/10 md:h-[220px] lg:h-[280px]">
              <Sparkles className="h-10 w-10 text-accent-bright" />
            </div>
          )}

          {/* Localização da clínica */}
          {endereco && (
            <div className="mt-3 flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent-bright" />
              <p className="text-sm font-medium text-primary">
                {endereco}
              </p>
            </div>
          )}

          <NotaClinica resumo={resumo} onAbrir={abrirAvaliacoes} />
        </div>

        {/* Abas grudadas logo abaixo do topo do app (h-16) — trocam o conteúdo exibido abaixo */}
        <div
          ref={abasRef}
          className="sticky top-16 z-10 scroll-mt-16 border-b bg-bg border-accent/10"
        >
          <nav className="no-scrollbar fade-x mx-auto flex max-w-3xl items-center justify-between gap-3 overflow-x-auto px-4 md:px-6">
            <TabItem label={t('appCliente.svcs.tabProcedures')} active={activeTab === 'procedimentos'} onClick={() => setActiveTab('procedimentos')} />
            <TabItem label={t('appCliente.svcs.tabDetails')} active={activeTab === 'detalhes'} onClick={() => setActiveTab('detalhes')} />
            <TabItem label={t('appCliente.svcs.tabTeam')} active={activeTab === 'profissionais'} onClick={() => setActiveTab('profissionais')} />
            <TabItem label={t('appCliente.svcs.tabPackages')} active={activeTab === 'pacotes'} onClick={() => setActiveTab('pacotes')} />
            <TabItem label={t('appCliente.svcs.tabReviews')} active={activeTab === 'avaliacoes'} onClick={() => setActiveTab('avaliacoes')} />
          </nav>
        </div>

        {activeTab === 'procedimentos' && (
          <ProcedimentosTab
            estado={estado}
            dispatch={dispatch}
            categoriasDisponiveis={dados.categoriasDisponiveis}
            advancedActive={advancedActive}
            loading={loading}
            servicos={servicosFiltrados}
            servicoPromoIds={dados.servicoPromoIds}
            targetServiceRef={targetServiceRef}
            onAbrir={(s) => navigate(`${prefix}/servico-detalhes`, { state: { service: s } })}
          />
        )}

        {activeTab === 'detalhes' && <DetalhesTab clinicHours={dados.clinicHours} />}

        {activeTab === 'profissionais' && (
          <ProfissionaisTab loading={loading} profissionais={dados.profissionais} />
        )}

        {activeTab === 'pacotes' && (
          <PacotesTab
            pacotes={dados.pacotes}
            pacotePromoIds={dados.pacotePromoIds}
            onAbrir={(p) => navigate(`${prefix}/pacote-detalhes`, { state: { pacote: p } })}
          />
        )}

        {activeTab === 'avaliacoes' && (
          <AvaliacoesTab loading={loading} avaliacoes={dados.avaliacoes} resumo={resumo} />
        )}

        <div className="h-24" />
      </div>

      {showFilters && (
        <FilterModal
          maxPrice={estado.maxPrice}
          sortBy={estado.sortBy}
          onChangeMaxPrice={(valor) => dispatch({ type: 'maxPrice', valor })}
          onChangeSortBy={(valor) => dispatch({ type: 'sortBy', valor })}
          onClose={() => dispatch({ type: 'filtros', aberto: false })}
          onClear={() => dispatch({ type: 'limparFiltros' })}
        />
      )}
    </div>
  );
}
