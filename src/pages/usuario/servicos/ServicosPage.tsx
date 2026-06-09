import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Accessibility,
  ArrowRight,
  Baby,
  Banknote,
  CalendarCheck2,
  Car,
  ChevronDown,
  Clock,
  Copy,
  CreditCard,
  Facebook,
  Instagram,
  Linkedin,
  MapPin,
  Music2,
  Package,
  Phone,
  QrCode,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  User,
  Wifi,
  X,
  Youtube,
} from 'lucide-react';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import toast from 'react-hot-toast';
import { useAppConfig } from '@/stores/appConfig';
import type { Comodidades, FormasPagamento, RedeSocial } from '@/stores/appConfig';
import { useClinicSelection } from '@/stores/clinicSelection';
import { packagesRepo } from '@/repositories/packages';
import { professionalsRepo } from '@/repositories/professionals';
import { promotionsRepo } from '@/repositories/promotions';
import { servicesRepo } from '@/repositories/services';
import { evaluationsRepo } from '@/repositories/evaluations';
import type {
  EvaluationModel,
  PacoteTemplateModel,
  ProfessionalModel,
  ServiceModel,
} from '@/types/models';
import { isServicePromo } from '@/types/models';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';
import { BackButton } from '@/components/common/BackButton';
import { COLOR_PRIMARY, COLOR_ACCENT, COLOR_BG } from '@/theme/tokens';
import { useT, useI18n } from '@/i18n';

type SortBy = 'Popularidade' | 'Preço: Menor' | 'Preço: Maior' | 'A-Z';

const SORT_KEY: Record<SortBy, string> = {
  'Popularidade': 'cli.svcs.sortPopular',
  'Preço: Menor': 'cli.svcs.sortPriceLow',
  'Preço: Maior': 'cli.svcs.sortPriceHigh',
  'A-Z': 'cli.svcs.sortAZ',
};

export default function ServicosPage() {
  const navigate = useNavigate();
  const t = useT();
  const location = useLocation();
  const initialState = (location.state as { initialCategory?: string; initialServiceId?: string }) ?? {};

  const { logoUrl, whatsapp, telefoneFixo: telefone, endereco, nomeComercial } = useAppConfig();
  const clinicaId = useClinicSelection((s) => s.id);
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';

  const [services, setServices] = useState<ServiceModel[]>([]);
  const [pacotes, setPacotes] = useState<PacoteTemplateModel[]>([]);
  const [servicoPromoIds, setServicoPromoIds] = useState<Set<string>>(new Set());
  const [pacotePromoIds, setPacotePromoIds] = useState<Set<string>>(new Set());
  const [profissionais, setProfissionais] = useState<ProfessionalModel[]>([]);
  const [avaliacoes, setAvaliacoes] = useState<EvaluationModel[]>([]);
  const [clinicHours, setClinicHours] = useState<Record<number, any>>({});
  const [categoriaSelecionada, setCategoriaSelecionada] = useState<string | null>(
    initialState.initialCategory ?? null
  );
  const [maxPrice, setMaxPrice] = useState(2000);
  const [sortBy, setSortBy] = useState<SortBy>('Popularidade');

  // Search
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ServiceModel[]>([]);
  const [searching, setSearching] = useState(false);
  const debounceRef = useRef<number | null>(null);

  // Aba ativa (troca o conteúdo exibido abaixo)
  type TabKey = 'procedimentos' | 'detalhes' | 'profissionais' | 'pacotes' | 'avaliacoes';
  const [activeTab, setActiveTab] = useState<TabKey>('procedimentos');
  const targetServiceRef = useRef<HTMLDivElement | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [showCategoryMenu, setShowCategoryMenu] = useState(false);
  const categoryMenuRef = useRef<HTMLDivElement | null>(null);

  // Load data (TanStack Query: busca; o efeito abaixo semeia os estados locais).
  const { data: pageData, isLoading: loading } = useQuery({
    queryKey: ['cliente', 'servicos-page', clinicaId],
    enabled: !!clinicaId,
    queryFn: async () => {
      const cId = clinicaId as string;
      const [srvs, cats, pkgs, promos, profs, avals, hours] = await Promise.all([
        servicesRepo.listActive(cId),
        servicesRepo.listCategories(cId),
        packagesRepo.listTemplates(cId, true),
        promotionsRepo.listActive(cId),
        professionalsRepo.listClinicPublic(cId).catch(() => [] as ProfessionalModel[]),
        evaluationsRepo.listByClinic(cId).catch(() => [] as EvaluationModel[]),
        professionalsRepo.getClinicHours(cId).catch(() => ({} as Record<number, any>)),
      ]);
      return { srvs, cats, pkgs, promos, profs, avals, hours };
    },
  });

  useEffect(() => {
    if (!pageData) return;
    const { srvs, cats, pkgs, promos, profs, avals, hours } = pageData;
    setServices(srvs);
    setPacotes(pkgs);
    setProfissionais(profs as ProfessionalModel[]);
    setAvaliacoes(avals as EvaluationModel[]);
    setClinicHours(hours as Record<number, any>);
    const sIds = new Set<string>();
    const pIds = new Set<string>();
    promos.forEach((p) => {
      if (p.servicoId) sIds.add(p.servicoId);
      if (p.pacoteId) pIds.add(p.pacoteId);
    });
    setServicoPromoIds(sIds);
    setPacotePromoIds(pIds);

    const ativasLower = new Set(srvs.map((s) => s.categoriaNome?.toLowerCase()).filter(Boolean));
    const visibleCats = cats.filter((c) => ativasLower.has(c.nome.toLowerCase())).map((c) => c.nome);
    setCategoriasDisponiveis(visibleCats);

    if (initialState.initialServiceId) {
      const target = srvs.find((s) => s.id === initialState.initialServiceId);
      if (target) {
        setCategoriaSelecionada(target.categoriaNome ?? null);
        setHighlightedId(target.id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageData, initialState.initialServiceId]);

  const [categoriasDisponiveis, setCategoriasDisponiveis] = useState<string[]>([]);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  // Scroll to target service after load
  useEffect(() => {
    if (!loading && highlightedId && targetServiceRef.current) {
      targetServiceRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [loading, highlightedId]);

  // Close menus on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (categoryMenuRef.current && !categoryMenuRef.current.contains(e.target as Node)) {
        setShowCategoryMenu(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Debounced search
  const onSearchChange = (q: string) => {
    setSearchQuery(q);
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    if (!q) {
      setSearchResults([]);
      return;
    }
    debounceRef.current = window.setTimeout(async () => {
      if (q.length < 2 || !clinicaId) return;
      setSearching(true);
      try {
        setSearchResults(await servicesRepo.search(clinicaId, q));
      } finally {
        setSearching(false);
      }
    }, 500);
  };

  const toggleSearch = () => {
    setShowSearch((s) => !s);
    if (showSearch) {
      setSearchQuery('');
      setSearchResults([]);
    }
  };

  const servicosFiltrados = useMemo(() => {
    let list = services.filter(
      (s) =>
        (categoriaSelecionada == null || s.categoriaNome === categoriaSelecionada) &&
        s.preco <= maxPrice
    );
    if (sortBy === 'Preço: Menor') list = [...list].sort((a, b) => a.preco - b.preco);
    else if (sortBy === 'Preço: Maior') list = [...list].sort((a, b) => b.preco - a.preco);
    else if (sortBy === 'A-Z') list = [...list].sort((a, b) => a.nome.localeCompare(b.nome));
    return list;
  }, [services, categoriaSelecionada, maxPrice, sortBy]);

  const advancedActive = maxPrice < 2000 || sortBy !== 'Popularidade';

  const openWhatsApp = () => {
    const raw = (whatsapp ?? '').replace(/\D/g, '');
    if (!raw) return toast.error(t('cli.svcs.noWhatsapp'));
    const phone = raw.startsWith('55') ? raw : `55${raw}`;
    const msg = `${t('cli.svcs.waMsgA')}${nomeComercial}.`;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  const openMap = () => {
    if (!endereco) return toast.error(t('cli.svcs.noAddress'));
    const q = encodeURIComponent(endereco);
    window.open(`https://www.google.com/maps/search/?api=1&query=${q}`, '_blank');
  };

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t('cli.svcs.copied'));
    } catch {
      toast.error(t('chk.copyError'));
    }
  };

  return (
    <div className="-mx-4 -mt-6 md:-mx-6 lg:-mx-8" style={{ backgroundColor: COLOR_BG }}>
      <div className="mx-auto max-w-6xl">
        {/* Header */}
        <div className="sticky top-0 z-30 backdrop-blur" style={{ backgroundColor: `${COLOR_BG}E6` }}>
          <div className="flex items-center gap-3 px-4 py-4 md:px-6 lg:px-8">
            {!showSearch ? (
              <>
                <BackButton onClick={() => navigate('/clinicas')} />
                <h1
                  className="flex-1 text-center font-display text-xl font-bold md:text-2xl"
                  style={{ color: COLOR_PRIMARY }}
                >
                  {t('nav.servicos')}
                </h1>
                <button
                  onClick={toggleSearch}
                  className="rounded-full p-1.5 transition hover:bg-black/5"
                  aria-label={t('cli.svcs.search')}
                >
                  <Search className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
                </button>
              </>
            ) : (
              <div
                className="flex flex-1 items-center gap-3 rounded-[20px] bg-white px-4 py-2.5"
                style={{ boxShadow: '0 4px 10px rgba(0,0,0,0.03)' }}
              >
                <Search className="h-4 w-4" style={{ color: COLOR_ACCENT }} />
                <input
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={t('cli.svcs.searchPlaceholder')}
                  className="w-full bg-transparent text-sm text-ink placeholder:text-ink/30 focus:outline-none"
                />
                <button onClick={toggleSearch} aria-label={t('cli.svcs.closeSearch')}>
                  <X className="h-4 w-4" style={{ color: COLOR_ACCENT }} />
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
                onSelect={(s) => {
                  setActiveTab('procedimentos');
                  setHighlightedId(s.id);
                  setCategoriaSelecionada(s.categoriaNome ?? null);
                  toggleSearch();
                }}
              />
            </div>
          )}

          <div className="mx-4 md:mx-6 lg:mx-8 border-b" style={{ borderColor: `${COLOR_ACCENT}33` }} />
        </div>

        {/* Hero image — foto da clínica */}
        <div className="p-4 md:p-6 lg:p-8">
          {/* Nome da clínica */}
          {nomeComercial && (
            <h2
              className="mb-3 font-display text-2xl font-bold md:text-3xl lg:text-4xl"
              style={{ color: COLOR_PRIMARY }}
            >
              {nomeComercial}
            </h2>
          )}

          <div
            className="relative h-[180px] w-full overflow-hidden rounded-[20px] bg-cover bg-center shadow-card md:h-[220px] lg:h-[280px]"
            style={{
              backgroundImage: `url('${logoUrl ?? 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=1200&q=80'}')`,
              border: `1px solid ${COLOR_ACCENT}1A`,
            }}
          >
            <div className="absolute inset-0 bg-gradient-to-t from-black/15 via-transparent to-transparent" />
          </div>

          {/* Localização da clínica */}
          {endereco && (
            <div className="mt-3 flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{ color: COLOR_ACCENT }} />
              <p className="text-sm font-medium" style={{ color: COLOR_PRIMARY }}>
                {endereco}
              </p>
            </div>
          )}
        </div>

        {/* Sticky tabs — troca o conteúdo exibido abaixo */}
        <div
          className="sticky top-[60px] z-20 border-b md:top-[68px]"
          style={{ backgroundColor: COLOR_BG, borderColor: `${COLOR_ACCENT}1A` }}
        >
          <nav className="mx-auto flex max-w-3xl items-center justify-between gap-1 overflow-x-auto px-2 md:px-6">
            <TabItem label={t('cli.svcs.tabProcedures')} active={activeTab === 'procedimentos'} onClick={() => setActiveTab('procedimentos')} />
            <TabItem label={t('cli.svcs.tabDetails')} active={activeTab === 'detalhes'} onClick={() => setActiveTab('detalhes')} />
            <TabItem label={t('nav.profissionais')} active={activeTab === 'profissionais'} onClick={() => setActiveTab('profissionais')} />
            <TabItem label={t('cli.svcs.tabPackages')} active={activeTab === 'pacotes'} onClick={() => setActiveTab('pacotes')} />
            <TabItem label={t('cli.svcs.tabReviews')} active={activeTab === 'avaliacoes'} onClick={() => setActiveTab('avaliacoes')} />
          </nav>
        </div>

        {/* Procedimentos */}
        {activeTab === 'procedimentos' && (
          <section className="px-4 py-6 md:px-6 lg:px-8 lg:py-8">
            {/* Filtros */}
            <div className="flex items-center gap-3">
              <div className="relative flex-1" ref={categoryMenuRef}>
                <button
                  onClick={() => setShowCategoryMenu((v) => !v)}
                  className="flex h-12 w-full items-center justify-between rounded-[12px] bg-white px-4 text-left"
                  style={{
                    border: `1px solid ${COLOR_PRIMARY}1A`,
                    boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
                  }}
                >
                  <span
                    className="text-[13px] font-bold uppercase"
                    style={{ color: categoriaSelecionada ? COLOR_PRIMARY : `${COLOR_PRIMARY}99` }}
                  >
                    {categoriaSelecionada ?? t('cli.svcs.allCategories')}
                  </span>
                  <ChevronDown className="h-4 w-4" style={{ color: COLOR_PRIMARY }} />
                </button>
                {showCategoryMenu && (
                  <div
                    className="absolute left-0 right-0 top-full z-20 mt-2 max-h-72 overflow-y-auto rounded-[12px] bg-white py-2"
                    style={{ boxShadow: '0 10px 20px rgba(0,0,0,0.08)' }}
                  >
                    <button
                      onClick={() => {
                        setCategoriaSelecionada(null);
                        setShowCategoryMenu(false);
                      }}
                      className="block w-full px-4 py-2 text-left text-sm font-bold hover:bg-bg"
                      style={{ color: COLOR_PRIMARY }}
                    >
                      {t('cli.svcs.all')}
                    </button>
                    {categoriasDisponiveis.map((cat) => (
                      <button
                        key={cat}
                        onClick={() => {
                          setCategoriaSelecionada(cat);
                          setShowCategoryMenu(false);
                        }}
                        className="block w-full px-4 py-2 text-left text-sm font-semibold hover:bg-bg"
                        style={{ color: COLOR_PRIMARY }}
                      >
                        {cat.toUpperCase()}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                onClick={() => setShowFilters(true)}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] transition"
                style={{
                  backgroundColor: advancedActive ? COLOR_ACCENT : 'white',
                  border: `1px solid ${advancedActive ? COLOR_ACCENT : `${COLOR_PRIMARY}33`}`,
                  boxShadow: advancedActive
                    ? `0 4px 8px ${COLOR_ACCENT}4D`
                    : '0 2px 8px rgba(0,0,0,0.05)',
                }}
                aria-label={t('cli.svcs.advFilters')}
              >
                <SlidersHorizontal
                  className="h-5 w-5"
                  style={{ color: advancedActive ? 'white' : COLOR_PRIMARY }}
                />
              </button>
            </div>

            {/* Service cards */}
            <div className="mt-6">
              {loading ? (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-40 animate-pulse rounded-[15px] bg-white" />
                  ))}
                </div>
              ) : servicosFiltrados.length === 0 ? (
                <p className="py-10 text-center text-sm text-ink/40">
                  {t('cli.svcs.noProcedures')}
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {servicosFiltrados.map((s) => (
                    <ServiceCard
                      key={s.id}
                      service={s}
                      ref={highlightedId === s.id ? targetServiceRef : undefined}
                      isVinculadoPromocao={servicoPromoIds.has(s.id)}
                      highlighted={highlightedId === s.id}
                      onClick={() => navigate(`${prefix}/servico-detalhes`, { state: { service: s } })}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Detalhes */}
        {activeTab === 'detalhes' && (
          <DetalhesTab
            clinicHours={clinicHours}
            endereco={endereco}
            whatsapp={whatsapp}
            telefone={telefone}
            onWhatsApp={openWhatsApp}
            onMap={openMap}
            onCopy={copyToClipboard}
          />
        )}

        {/* Profissionais */}
        {activeTab === 'profissionais' && (
          <ProfissionaisTab loading={loading} profissionais={profissionais} />
        )}

        {/* Pacotes */}
        {activeTab === 'pacotes' && (
          <section className="px-4 py-6 md:px-6 lg:px-8 lg:py-8">
            <p
              className="text-[11px] font-bold uppercase tracking-[1.2px]"
              style={{ color: COLOR_ACCENT }}
            >
              {t('cli.svcs.savingsResults')}
            </p>
            <h2
              className="font-display text-2xl font-bold md:text-3xl"
              style={{ color: COLOR_PRIMARY }}
            >
              {t('cli.svcs.treatmentPackages')}
            </h2>

            <div className="mt-6">
              {pacotes.length === 0 ? (
                <p className="text-sm text-ink/40">{t('cli.svcs.noPackages')}</p>
              ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {pacotes.map((p) => (
                    <PackageCard
                      key={p.id}
                      pacote={p}
                      isVinculadoPromocao={pacotePromoIds.has(p.id)}
                      onClick={() => navigate(`${prefix}/pacote-detalhes`, { state: { pacote: p } })}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Avaliações */}
        {activeTab === 'avaliacoes' && (
          <AvaliacoesTab loading={loading} avaliacoes={avaliacoes} />
        )}

        <div className="h-24" />
      </div>

      {/* Filter modal */}
      {showFilters && (
        <FilterModal
          maxPrice={maxPrice}
          sortBy={sortBy}
          onChangeMaxPrice={setMaxPrice}
          onChangeSortBy={setSortBy}
          onClose={() => setShowFilters(false)}
          onClear={() => {
            setMaxPrice(2000);
            setSortBy('Popularidade');
          }}
        />
      )}
    </div>
  );
}

/* =================== Sub-components =================== */

function TabItem({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="group whitespace-nowrap px-1 py-4 transition"
      style={{
        borderBottom: `2px solid ${active ? COLOR_PRIMARY : 'transparent'}`,
      }}
    >
      <span
        className="font-display text-[13px] font-black tracking-wider transition-colors group-hover:opacity-80 md:text-[14px]"
        style={{ color: active ? COLOR_PRIMARY : '#9AA39E' }}
      >
        {label}
      </span>
    </button>
  );
}

const ServiceCard = ({
  service,
  isVinculadoPromocao,
  highlighted,
  onClick,
  ref,
}: {
  service: ServiceModel;
  isVinculadoPromocao: boolean;
  highlighted?: boolean;
  onClick: () => void;
  ref?: React.RefObject<HTMLDivElement>;
}) => {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const promo = isServicePromo(service);
  const showOferta = promo || isVinculadoPromocao;
  return (
    <div
      ref={ref as any}
      onClick={onClick}
      className={cn(
        'flex cursor-pointer gap-4 rounded-[15px] bg-white p-3 transition-all hover:-translate-y-0.5 hover:shadow-elev active:scale-[.99]',
        highlighted && 'ring-2 ring-offset-2'
      )}
      style={{
        boxShadow: '0 4px 10px rgba(0,0,0,0.03)',
        ...(highlighted ? { boxShadow: `0 0 0 2px ${COLOR_ACCENT}` } : {}),
      }}
    >
      {/* Image */}
      <div className="relative h-[110px] w-[110px] shrink-0 overflow-hidden rounded-[10px]">
        {service.imagemUrl ? (
          <img src={service.imagemUrl} alt={service.nome} className="h-full w-full object-cover" />
        ) : (
          <div
            className="flex h-full w-full items-center justify-center"
            style={{ backgroundColor: `${COLOR_ACCENT}1A` }}
          >
            <Sparkles className="h-8 w-8" style={{ color: COLOR_ACCENT }} />
          </div>
        )}
        {/* Category badge */}
        <span
          className="absolute bottom-1.5 left-1.5 rounded px-1.5 py-0.5 text-[7px] font-bold uppercase tracking-wide"
          style={{ backgroundColor: 'rgba(255,255,255,0.9)', color: COLOR_PRIMARY }}
        >
          {service.categoriaNome ?? t('cli.svcs.general')}
        </span>
        {showOferta && (
          <span
            className="absolute bottom-1.5 right-1.5 rounded px-1.5 py-0.5 text-[7px] font-bold uppercase text-white"
            style={{ backgroundColor: `${COLOR_ACCENT}E6` }}
          >
            {t('cli.svc.offer')}
          </span>
        )}
      </div>

      {/* Content */}
      <div className="flex flex-1 flex-col">
        <h3
          className="font-display text-[17px] font-bold leading-tight md:text-lg"
          style={{ color: COLOR_PRIMARY }}
        >
          {service.nome}
        </h3>
        {service.descricao && (
          <p
            className="mt-1 text-[12px] leading-snug text-ink/60"
            style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
          >
            {service.descricao}
          </p>
        )}

        <div className="mt-2">
          {promo ? (
            <>
              <p className="text-[12px] font-medium line-through text-ink/40">
                {currency(service.preco)}
              </p>
              <p className="text-[18px] font-bold" style={{ color: COLOR_ACCENT }}>
                {currency(service.precoPromocional!)}
              </p>
              {service.dataFimPromocao && (
                <div className="mt-0.5 flex items-center gap-1">
                  <CalendarCheck2 className="h-3 w-3" style={{ color: COLOR_ACCENT }} />
                  <p className="text-[11px] font-semibold" style={{ color: COLOR_ACCENT }}>
                    {t('cli.svcs.offerValidUntil')}{new Date(service.dataFimPromocao).toLocaleDateString(lang, { day: '2-digit', month: '2-digit', year: '2-digit' })}
                  </p>
                </div>
              )}
            </>
          ) : (
            <p className="text-[17px] font-bold" style={{ color: COLOR_ACCENT }}>
              {currency(service.preco)}
            </p>
          )}
        </div>

        <div className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-ink/80">
          <Clock className="h-3.5 w-3.5" style={{ color: COLOR_ACCENT }} />
          {service.duracaoMinutos} min
        </div>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
          className="group/btn mt-2 flex w-full items-center justify-center gap-2 rounded-[12px] py-2.5 text-xs font-bold text-white transition hover:opacity-95 active:scale-[.98]"
          style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
        >
          {t('cli.svc.bookNow')}
          <ArrowRight className="h-3 w-3 transition-transform group-hover/btn:translate-x-0.5" />
        </button>
      </div>
    </div>
  );
};

function PackageCard({
  pacote,
  isVinculadoPromocao,
  onClick,
}: {
  pacote: PacoteTemplateModel;
  isVinculadoPromocao: boolean;
  onClick: () => void;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const promo =
    pacote.precoPromocional != null && pacote.precoPromocional < pacote.valorTotal;
  const showOferta = promo || isVinculadoPromocao;
  return (
    <div
      onClick={onClick}
      className="flex cursor-pointer gap-4 rounded-[15px] bg-white p-4 transition-all hover:-translate-y-0.5 hover:shadow-elev active:scale-[.99]"
      style={{
        boxShadow: '0 4px 10px rgba(0,0,0,0.03)',
        border: `1px solid ${COLOR_ACCENT}1A`,
      }}
    >
      <div className="relative h-[100px] w-[100px] shrink-0 overflow-hidden rounded-[12px]">
        {pacote.imagemUrl ? (
          <img src={pacote.imagemUrl} alt={pacote.titulo} className="h-full w-full object-cover" />
        ) : (
          <div
            className="flex h-full w-full items-center justify-center"
            style={{ backgroundColor: `${COLOR_ACCENT}0D` }}
          >
            <Package className="h-8 w-8" style={{ color: COLOR_ACCENT }} />
          </div>
        )}
        {showOferta && (
          <span
            className="absolute bottom-1.5 left-1.5 rounded px-1.5 py-0.5 text-[7px] font-bold uppercase text-white"
            style={{ backgroundColor: `${COLOR_ACCENT}E6` }}
          >
            {t('cli.svc.offer')}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col">
        <h3
          className="font-display text-[17px] font-bold leading-tight md:text-lg"
          style={{ color: COLOR_PRIMARY }}
        >
          {pacote.titulo}
        </h3>
        {pacote.descricao && (
          <p
            className="mt-1 text-[12px] leading-snug text-ink/60"
            style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
          >
            {pacote.descricao}
          </p>
        )}

        <div className="mt-2">
          <p className="text-[10px] font-bold uppercase text-ink/40">{t('cli.svcs.packageValue')}</p>
          {promo ? (
            <>
              <p className="text-[12px] font-medium line-through text-ink/40">
                {currency(pacote.valorTotal)}
              </p>
              <p className="font-display text-[20px] font-bold" style={{ color: COLOR_ACCENT }}>
                {currency(pacote.precoPromocional!)}
              </p>
              {pacote.dataFimPromocao && (
                <div className="mt-0.5 flex items-center gap-1">
                  <CalendarCheck2 className="h-3 w-3" style={{ color: COLOR_ACCENT }} />
                  <p className="text-[11px] font-semibold" style={{ color: COLOR_ACCENT }}>
                    {t('cli.svcs.offerValidUntil')}{new Date(pacote.dataFimPromocao).toLocaleDateString(lang, { day: '2-digit', month: '2-digit', year: '2-digit' })}
                  </p>
                </div>
              )}
            </>
          ) : (
            <p className="font-display text-[18px] font-bold" style={{ color: COLOR_ACCENT }}>
              {currency(pacote.valorTotal)}
            </p>
          )}
        </div>

        <div className="mt-2">
          <span
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-bold"
            style={{ backgroundColor: `${COLOR_PRIMARY}0D`, color: COLOR_PRIMARY }}
          >
            <Sparkles className="h-3 w-3" />
            {pacote.quantidadeSessoes} {t('cli.pkgc.sessions')}
          </span>
        </div>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
          className="group/btn mt-3 flex w-full items-center justify-center gap-2 rounded-[12px] py-2.5 text-xs font-bold text-white transition hover:opacity-95 active:scale-[.98]"
          style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
        >
          {t('cli.svc.bookNow')}
          <ArrowRight className="h-3 w-3 transition-transform group-hover/btn:translate-x-0.5" />
        </button>
      </div>
    </div>
  );
}

/* =================== Detalhes / Profissionais / Avaliações =================== */

const COMODIDADE_META: Record<string, { labelKey: string; icon: any }> = {
  wifi: { labelKey: 'Wi-Fi', icon: Wifi },
  estacionamento: { labelKey: 'det.parking', icon: Car },
  acessibilidade: { labelKey: 'det.accessibility', icon: Accessibility },
  atendimento_crianca: { labelKey: 'det.childCare', icon: Baby },
};

const PAGAMENTO_META: Record<string, { labelKey: string; icon: any }> = {
  pix: { labelKey: 'cli.help.payPix', icon: QrCode },
  debito: { labelKey: 'cli.svcs.payDebit', icon: CreditCard },
  credito: { labelKey: 'cli.svcs.payCredit', icon: CreditCard },
  dinheiro: { labelKey: 'forma.dinheiro', icon: Banknote },
};

const REDE_META: Record<string, { label: string; icon: any; url: (h: string) => string }> = {
  instagram: { label: 'Instagram', icon: Instagram, url: (h) => `https://instagram.com/${h}` },
  facebook: { label: 'Facebook', icon: Facebook, url: (h) => `https://facebook.com/${h}` },
  tiktok: { label: 'TikTok', icon: Music2, url: (h) => `https://www.tiktok.com/@${h}` },
  youtube: { label: 'YouTube', icon: Youtube, url: (h) => `https://www.youtube.com/@${h}` },
  linkedin: { label: 'LinkedIn', icon: Linkedin, url: (h) => `https://www.linkedin.com/in/${h}` },
};

const DIAS_ORDEM = [1, 2, 3, 4, 5, 6, 0];

// Nome do dia da semana no idioma ativo (Dom=0). 2024-01-07 é um domingo.
function weekdayLabel(dia: number, lang: string): string {
  const d = new Date(2024, 0, 7 + dia);
  const s = new Intl.DateTimeFormat(lang, { weekday: 'long' }).format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function DetalhesSectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-3 font-display text-xl font-bold md:text-2xl" style={{ color: COLOR_PRIMARY }}>
      {children}
    </h3>
  );
}

function DetalhesTab({
  clinicHours,
  endereco,
  whatsapp,
  telefone,
  onWhatsApp,
  onMap,
  onCopy,
}: {
  clinicHours: Record<number, any>;
  endereco: string | null;
  whatsapp: string | null;
  telefone: string | null;
  onWhatsApp: () => void;
  onMap: () => void;
  onCopy: (text: string) => void;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { sobre, comodidades, formasPagamento, redesSociais } = useAppConfig();

  const comodidadesAtivas = (Object.keys(COMODIDADE_META) as (keyof Comodidades)[]).filter(
    (k) => comodidades?.[k]
  );
  const pagamentosAtivos = (Object.keys(PAGAMENTO_META) as (keyof FormasPagamento)[]).filter(
    (k) => formasPagamento?.[k]
  );
  const redes = (redesSociais ?? []).filter((r: RedeSocial) => r.handle && REDE_META[r.rede]);

  const hhmm = (t?: string | null) => (t ? String(t).slice(0, 5) : '');

  return (
    <div className="space-y-8 px-4 py-6 md:px-6 lg:px-8 lg:py-8">
      {/* Sobre */}
      <section>
        <DetalhesSectionTitle>{t('det.about')}</DetalhesSectionTitle>
        <p className="text-sm leading-relaxed text-ink/80">
          {sobre?.trim() ? sobre : t('cli.svcs.noAbout')}
        </p>
      </section>

      {/* Comodidades */}
      {comodidadesAtivas.length > 0 && (
        <section>
          <DetalhesSectionTitle>{t('det.amenities')}</DetalhesSectionTitle>
          <div className="flex flex-wrap gap-5">
            {comodidadesAtivas.map((k) => {
              const meta = COMODIDADE_META[k];
              const Icon = meta.icon;
              const estacionamentoPago = k === 'estacionamento' && !!comodidades?.estacionamento_pago;
              return (
                <div key={k} className="flex w-20 flex-col items-center gap-2 text-center">
                  <span
                    className="relative flex h-14 w-14 items-center justify-center rounded-full bg-white shadow-card"
                    style={{ color: COLOR_PRIMARY, border: `1px solid ${COLOR_ACCENT}33` }}
                  >
                    <Icon className="h-6 w-6" />
                    {estacionamentoPago && (
                      <span
                        className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full text-white shadow-sm"
                        style={{ backgroundColor: COLOR_ACCENT }}
                        title={t('cli.svcs.paidParking')}
                      >
                        <Banknote className="h-3 w-3" />
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] font-semibold" style={{ color: COLOR_PRIMARY }}>
                    {t(meta.labelKey)}
                    {estacionamentoPago && (
                      <span className="block text-[10px] font-normal" style={{ color: COLOR_ACCENT }}>
                        {t('cli.pkg.paid')}
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Horários de atendimento */}
      <section>
        <DetalhesSectionTitle>{t('cli.svcs.hours')}</DetalhesSectionTitle>
        <div className="overflow-hidden rounded-[16px] bg-white shadow-card">
          {DIAS_ORDEM.map((dia) => {
            const row = clinicHours?.[dia];
            const aberto = row && !row.fechado;
            return (
              <div
                key={dia}
                className="flex items-center justify-between border-b px-4 py-3 last:border-b-0"
                style={{ borderColor: `${COLOR_ACCENT}1A` }}
              >
                <span className="text-sm font-semibold" style={{ color: COLOR_PRIMARY }}>
                  {weekdayLabel(dia, lang)}
                </span>
                <span
                  className="text-sm font-medium"
                  style={{ color: aberto ? COLOR_PRIMARY : '#B91C1C' }}
                >
                  {aberto ? `${hhmm(row.hora_inicio)} - ${hhmm(row.hora_fim)}` : t('cli.help.closed')}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Endereço */}
      <section>
        <DetalhesSectionTitle>{t('cli.svcs.address')}</DetalhesSectionTitle>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{ color: COLOR_ACCENT }} />
            <p className="text-sm font-medium" style={{ color: '#1F1F1F' }}>
              {endereco ?? t('cli.svcs.noAddress')}
            </p>
          </div>
          {endereco && (
            <button
              onClick={onMap}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold text-white sm:w-auto sm:shrink-0"
              style={{ backgroundColor: COLOR_PRIMARY }}
            >
              <MapPin className="h-4 w-4" />
              {t('cli.svcs.openMaps')}
            </button>
          )}
        </div>
      </section>

      {/* Formas de pagamento */}
      {pagamentosAtivos.length > 0 && (
        <section>
          <DetalhesSectionTitle>{t('cli.svcs.paymentMethods')}</DetalhesSectionTitle>
          <div className="flex flex-wrap gap-3">
            {pagamentosAtivos.map((k) => {
              const meta = PAGAMENTO_META[k];
              const Icon = meta.icon;
              return (
                <span
                  key={k}
                  className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 shadow-card"
                  style={{ color: COLOR_PRIMARY, border: `1px solid ${COLOR_ACCENT}33` }}
                >
                  <Icon className="h-4 w-4" style={{ color: COLOR_ACCENT }} />
                  <span className="text-sm font-semibold">{t(meta.labelKey)}</span>
                </span>
              );
            })}
          </div>
        </section>
      )}

      {/* Redes sociais */}
      {redes.length > 0 && (
        <section>
          <DetalhesSectionTitle>{t('cli.svcs.socials')}</DetalhesSectionTitle>
          <div className="flex flex-wrap gap-3">
            {redes.map((r, i) => {
              const meta = REDE_META[r.rede];
              const Icon = meta.icon;
              return (
                <a
                  key={`${r.rede}-${i}`}
                  href={meta.url(r.handle)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 shadow-card transition hover:shadow-elev"
                  style={{ color: COLOR_PRIMARY, border: `1px solid ${COLOR_ACCENT}33` }}
                >
                  <Icon className="h-4 w-4" style={{ color: COLOR_ACCENT }} />
                  <span className="text-sm font-semibold">@{r.handle}</span>
                </a>
              );
            })}
          </div>
        </section>
      )}

      {/* Contato */}
      {(whatsapp || telefone) && (
        <section>
          <DetalhesSectionTitle>{t('cli.svcs.contactUs')}</DetalhesSectionTitle>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {whatsapp && (
              <ContactItem
                icon={<WhatsAppIcon className="h-5 w-5" style={{ color: COLOR_ACCENT }} />}
                title="WhatsApp"
                value={whatsapp}
                action={{ label: t('cli.svcs.call'), onClick: onWhatsApp }}
              />
            )}
            {telefone && (
              <ContactItem
                icon={<Phone className="h-5 w-5" style={{ color: COLOR_ACCENT }} />}
                title={t('cli.svcs.landline')}
                value={telefone}
                action={{
                  label: t('cli.svcs.copy'),
                  icon: <Copy className="h-3 w-3" />,
                  onClick: () => onCopy(telefone),
                }}
              />
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function ProfissionaisTab({
  loading,
  profissionais,
}: {
  loading: boolean;
  profissionais: ProfessionalModel[];
}) {
  const t = useT();
  return (
    <section className="px-4 py-6 md:px-6 lg:px-8 lg:py-8">
      <p className="text-[11px] font-bold uppercase tracking-[1.6px]" style={{ color: COLOR_ACCENT }}>
        {t('cli.svcs.whoCares')}
      </p>
      <h2 className="font-display text-2xl font-bold md:text-3xl" style={{ color: COLOR_PRIMARY }}>
        {t('cli.svcs.ourProfessionals')}
      </h2>

      <div className="mt-6">
        {loading ? (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-48 animate-pulse rounded-[16px] bg-white" />
            ))}
          </div>
        ) : profissionais.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink/40">
            {t('cli.svcs.noProfsRegistered')}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {profissionais.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-4 rounded-[16px] bg-white p-4 shadow-card"
              >
                <div
                  className="h-20 w-20 shrink-0 overflow-hidden rounded-full"
                  style={{ border: `2px solid ${COLOR_ACCENT}` }}
                >
                  {p.avatarUrl ? (
                    <img src={p.avatarUrl} alt={p.nomeCompleto} className="h-full w-full object-cover" />
                  ) : (
                    <div
                      className="flex h-full w-full items-center justify-center"
                      style={{ backgroundColor: `${COLOR_PRIMARY}14` }}
                    >
                      <User className="h-8 w-8" style={{ color: COLOR_PRIMARY }} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    className="font-display text-lg font-bold leading-tight md:text-xl"
                    style={{ color: COLOR_PRIMARY }}
                  >
                    {p.nomeCompleto}
                  </p>
                  <p
                    className="mt-1 font-sans text-sm font-semibold uppercase tracking-wide"
                    style={{ color: COLOR_ACCENT }}
                  >
                    {p.cargo || t('bk.specialist')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function Stars({ nota }: { nota: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          className="h-4 w-4"
          style={{ color: COLOR_ACCENT }}
          fill={i < nota ? COLOR_ACCENT : 'none'}
        />
      ))}
    </div>
  );
}

function AvaliacoesTab({
  loading,
  avaliacoes,
}: {
  loading: boolean;
  avaliacoes: EvaluationModel[];
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const media =
    avaliacoes.length > 0
      ? avaliacoes.reduce((acc, a) => acc + (a.nota ?? 0), 0) / avaliacoes.length
      : 0;

  return (
    <section className="px-4 py-6 md:px-6 lg:px-8 lg:py-8">
      <h2 className="font-display text-2xl font-bold md:text-3xl" style={{ color: COLOR_PRIMARY }}>
        {t('cli.svcs.tabReviews')}
      </h2>
      {avaliacoes.length > 0 && (
        <div className="mt-2 flex items-center gap-2">
          <span className="font-display text-2xl font-bold" style={{ color: COLOR_PRIMARY }}>
            {media.toFixed(1).replace('.', ',')}
          </span>
          <Stars nota={Math.round(media)} />
          <span className="text-sm text-ink-muted">
            ({avaliacoes.length} {avaliacoes.length === 1 ? t('cli.svcs.reviewSingular') : t('cli.svcs.reviewPlural')})
          </span>
        </div>
      )}

      <div className="mt-6 space-y-3">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-[16px] bg-white" />
          ))
        ) : avaliacoes.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink/40">
            {t('cli.svcs.noReviews')}
          </p>
        ) : (
          avaliacoes.map((a) => (
            <div key={a.id} className="rounded-[16px] bg-white p-4 shadow-card">
              <div className="flex items-start gap-3">
                <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full">
                  {a.clientAvatarUrl ? (
                    <img src={a.clientAvatarUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div
                      className="flex h-full w-full items-center justify-center"
                      style={{ backgroundColor: `${COLOR_PRIMARY}14` }}
                    >
                      <User className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <p className="font-display text-sm font-bold" style={{ color: COLOR_PRIMARY }}>
                      {a.clientName ?? t('common.cliente')}
                    </p>
                    {a.criadoEm && (
                      <span className="text-[11px] text-ink-muted">
                        {new Date(a.criadoEm).toLocaleDateString(lang)}
                      </span>
                    )}
                  </div>
                  <div className="mt-1">
                    <Stars nota={a.nota} />
                  </div>
                  {a.comentario && (
                    <p className="mt-2 text-sm leading-snug text-ink/80">{a.comentario}</p>
                  )}
                  {a.serviceName && (
                    <p className="mt-1.5 text-[11px] font-semibold" style={{ color: COLOR_ACCENT }}>
                      {a.serviceName}
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

function ContactItem({
  icon,
  title,
  value,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  value: string;
  action: { label: string; onClick: () => void; icon?: React.ReactNode };
}) {
  return (
    <div
      className="flex items-center gap-3 rounded-[15px] bg-white p-4"
      style={{ border: '1px solid rgba(0,0,0,0.05)' }}
    >
      <div className="h-6 w-6">{icon}</div>
      <div className="flex-1">
        <p className="text-[10px] font-bold uppercase text-ink/40">{title}</p>
        <p className="text-sm font-semibold text-ink">{value}</p>
      </div>
      <button
        onClick={action.onClick}
        className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide"
        style={{ color: COLOR_ACCENT }}
      >
        {action.icon}
        {action.label}
      </button>
    </div>
  );
}

function SearchResults({
  results,
  searching,
  onSelect,
}: {
  results: ServiceModel[];
  searching: boolean;
  onSelect: (s: ServiceModel) => void;
}) {
  const t = useT();
  if (searching) {
    return (
      <div className="flex justify-center p-4">
        <div
          className="h-5 w-5 animate-spin rounded-full border-2 border-t-transparent"
          style={{ borderColor: COLOR_ACCENT, borderTopColor: 'transparent' }}
        />
      </div>
    );
  }
  if (results.length === 0) {
    return (
      <p className="px-2 text-sm" style={{ color: `${COLOR_PRIMARY}80` }}>
        {t('cli.svcs.noResults')}
      </p>
    );
  }
  return (
    <div
      className="rounded-[15px] bg-white p-3"
      style={{ boxShadow: '0 10px 15px rgba(0,0,0,0.05)' }}
    >
      <ul className="divide-y divide-divider/40">
        {results.map((s) => {
          const promo = isServicePromo(s);
          return (
            <li key={s.id}>
              <button
                onClick={() => onSelect(s)}
                className="flex w-full items-center gap-3 px-1 py-3 text-left"
              >
                <img
                  src={s.imagemUrl ?? 'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?w=100'}
                  alt=""
                  className="h-10 w-10 rounded-lg object-cover"
                />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <p
                      className="font-display text-base font-bold"
                      style={{ color: COLOR_PRIMARY }}
                    >
                      {s.nome}
                    </p>
                    {promo && (
                      <span
                        className="rounded px-1 py-0.5 text-[6px] font-bold uppercase text-white"
                        style={{ backgroundColor: `${COLOR_ACCENT}E6` }}
                      >
                        {t('cli.svc.offer')}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-bold" style={{ color: COLOR_PRIMARY }}>
                    {currency(s.preco)}
                  </p>
                </div>
                <ArrowRight className="h-3 w-3" style={{ color: COLOR_ACCENT }} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function FilterModal({
  maxPrice,
  sortBy,
  onChangeMaxPrice,
  onChangeSortBy,
  onClose,
  onClear,
}: {
  maxPrice: number;
  sortBy: SortBy;
  onChangeMaxPrice: (v: number) => void;
  onChangeSortBy: (v: SortBy) => void;
  onClose: () => void;
  onClear: () => void;
}) {
  const t = useT();
  const options: SortBy[] = ['Popularidade', 'Preço: Menor', 'Preço: Maior', 'A-Z'];
  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 md:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-t-[30px] bg-white px-6 py-8 md:rounded-[24px]"
      >
        <div className="flex items-center justify-between">
          <h3
            className="font-display text-2xl font-bold"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('cli.svcs.advFiltersTitle')}
          </h3>
          <button onClick={onClose}>
            <X className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
          </button>
        </div>

        <div className="mt-6">
          <p
            className="text-sm font-bold"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('cli.svcs.maxPrice')} R$ {maxPrice}
          </p>
          <input
            type="range"
            min={0}
            max={2000}
            step={100}
            value={maxPrice}
            onChange={(e) => onChangeMaxPrice(Number(e.target.value))}
            className="mt-2 w-full accent-[#C7A36B]"
          />
        </div>

        <div className="mt-6">
          <p
            className="text-sm font-bold"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('cli.svcs.sortBy')}
          </p>
          <div className="mt-3 space-y-1">
            {options.map((opt) => (
              <label key={opt} className="flex cursor-pointer items-center gap-3 py-1.5">
                <input
                  type="radio"
                  name="sort"
                  checked={sortBy === opt}
                  onChange={() => onChangeSortBy(opt)}
                  className="accent-[#C7A36B]"
                />
                <span className="text-sm" style={{ color: COLOR_PRIMARY }}>
                  {t(SORT_KEY[opt])}
                </span>
              </label>
            ))}
          </div>
        </div>

        <button
          onClick={onClose}
          className="mt-6 w-full rounded-[15px] py-3.5 text-base font-bold text-white"
          style={{ backgroundColor: COLOR_PRIMARY }}
        >
          {t('cli.svcs.applyFilters')}
        </button>
        <button
          onClick={onClear}
          className="mt-3 block w-full text-center text-sm font-bold text-red-500 hover:underline"
        >
          {t('cli.svcs.clearFilters')}
        </button>
      </div>
    </div>
  );
}
