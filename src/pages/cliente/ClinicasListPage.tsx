import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PedidosVinculoCard } from '@/components/common/PedidosVinculoCard';
import { Building2, ChevronRight, Heart, Loader2, MapPin, Search, Star } from 'lucide-react';
import toast from 'react-hot-toast';
import { clinicasRepo } from '@/repositories/clinicas';
import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import type { ClinicaModel } from '@/types/models';
import type { EstadoLogin } from '@/types/navegacao';
import { Skeleton } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { cn } from '@/lib/cn';
import { humanizeError } from '@/lib/errors';
import { normalizar, notaParaOrdenar } from '@/utils/clinicasLista';
import { gravarLocal } from '@/lib/armazenamento';
import { enderecoEmLinhas } from '@/utils/enderecoClinica';
import { useI18n, useT } from '@/i18n';

const EMPTY_CLINICAS: ClinicaModel[] = [];

type Coord = { lat: number; lng: number };

const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Distância em km entre dois pontos (fórmula de Haversine). */
function haversineKm(a: Coord, b: Coord): number {
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const GEO_CACHE = 'lembre:geo:v1';

function lerGeoCache(): Record<string, Coord | null> {
  try {
    return JSON.parse(localStorage.getItem(GEO_CACHE) ?? '{}');
  } catch {
    return {};
  }
}

/**
 * Geocodifica um endereço via Nominatim (OpenStreetMap). Sem chave de API.
 * Endereço de clínica quase não muda: guarda o resultado no navegador para não
 * perguntar de novo (o Nominatim pede no máximo 1 consulta por segundo) e
 * desiste em 8s se o serviço não responder.
 */
async function geocodeAddress(query: string): Promise<Coord | null> {
  const cache = lerGeoCache();
  if (query in cache) return cache[query];
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
      query
    )}`;
    const res = await fetch(url, {
      headers: { 'Accept-Language': 'pt-BR' },
      signal: AbortSignal.timeout(8_000),
    });
    const data = await res.json();
    const coord =
      Array.isArray(data) && data[0] ? { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) } : null;
    // Sem armazenamento: só não guarda.
    gravarLocal(GEO_CACHE, JSON.stringify({ ...lerGeoCache(), [query]: coord }));
    return coord;
  } catch {
    return null;
  }
}

function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1).replace('.', ',')} km`;
}

/** Data de hoje por extenso (no idioma atual), com a primeira letra maiúscula. */
function hojeExtenso(lang: string): string {
  const s = new Date().toLocaleDateString(lang, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const primeiroNome = (nome?: string | null) => (nome ?? '').trim().split(' ')[0] || '';

type Filtro = 'todas' | 'proximas' | 'avaliadas' | 'favoritas';
type Vitrine = Awaited<ReturnType<typeof clinicasRepo.vitrine>>;
type Resumo = Vitrine[string] | undefined;

const SEM_VITRINE: Vitrine = {};
const SEM_FAVORITAS: string[] = [];

/** State da tela ao voltar do login (ex.: abrir já em "Favoritas"). */
export interface EstadoClinicas {
  filtro?: Filtro;
}

/** Nota com uma casa, no formato do idioma (4,8 / 4.8). */
const formatarNota = (nota: number, lang: string) =>
  nota.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Tela de tablet para cima? (o texto da busca encurta no celular). */
const TELA_LARGA = '(min-width: 768px)';
function useTelaLarga(): boolean {
  return useSyncExternalStore(
    (avisar) => {
      const m = window.matchMedia(TELA_LARGA);
      m.addEventListener('change', avisar);
      return () => m.removeEventListener('change', avisar);
    },
    () => window.matchMedia(TELA_LARGA).matches,
    () => true,
  );
}

/**
 * Lista de clínicas, acessível pela bottom nav (tab "Clínicas") tanto pra
 * visitantes quanto pra clientes logados. Busca por nome, serviço ou cidade e
 * filtros: mais próximas, mais bem avaliadas e favoritas (favoritas pede login).
 */
export default function ClinicasListPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { isAuthenticated, userNome, userId } = useAuth();
  const { setFromSlug } = useClinicSelection();
  const resultadosRef = useRef<HTMLDivElement>(null);
  const campoRef = useRef<HTMLInputElement>(null);
  const telaLarga = useTelaLarga();

  const { data: clinicas = EMPTY_CLINICAS, isLoading: loading } = useQuery({
    queryKey: ['cliente', 'clinicas-ativas'],
    queryFn: () => clinicasRepo.listAtivas(),
  });
  // Nota e serviços: se falhar, a lista segue sem eles.
  const { data: vitrine = SEM_VITRINE } = useQuery({
    queryKey: ['cliente', 'clinicas-vitrine'],
    queryFn: () => clinicasRepo.vitrine().catch(() => SEM_VITRINE),
  });
  const chaveFavoritas = ['cliente', 'clinicas-favoritas', userId] as const;
  const { data: favoritas = SEM_FAVORITAS } = useQuery({
    queryKey: chaveFavoritas,
    queryFn: () => clinicasRepo.favoritas(),
    enabled: isAuthenticated && !!userId,
  });

  // A busca filtra a própria lista enquanto se digita.
  const [search, setSearch] = useState('');
  const filtroInicial = (location.state as EstadoClinicas | null)?.filtro;
  const [filtro, setFiltro] = useState<Filtro>(
    filtroInicial === 'favoritas' && !isAuthenticated ? 'todas' : filtroInicial ?? 'todas',
  );

  // Proximidade
  const [distancias, setDistancias] = useState<Record<string, number>>({});
  const [localizando, setLocalizando] = useState(false);

  /** Sem login: vai para o login com o aviso e volta para cá depois. */
  const pedirLogin = (voltarEm: Filtro = 'todas') => {
    const estado: EstadoLogin = {
      from: '/clinicas',
      fromState: { filtro: voltarEm } satisfies EstadoClinicas,
      aviso: t('listaClinicas.loginParaAcessar'),
    };
    navigate('/login', { state: estado });
  };

  const buscarPorProximidade = () => {
    if (!('geolocation' in navigator)) {
      toast.error(t('listaClinicas.geoUnsupported'));
      return;
    }
    setLocalizando(true);
    setFiltro('proximas');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const me: Coord = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        try {
          const entries = await Promise.all(
            clinicas.map(async (c) => {
              const q = [c.endereco, c.cidade, c.uf].filter(Boolean).join(', ');
              if (!q) return [c.id, null] as const;
              const coord = await geocodeAddress(`${q}, Brasil`);
              return [c.id, coord ? haversineKm(me, coord) : null] as const;
            })
          );
          const map: Record<string, number> = {};
          entries.forEach(([id, dist]) => {
            if (dist != null) map[id] = dist;
          });
          setDistancias(map);
          if (Object.keys(map).length === 0) {
            toast.error(t('listaClinicas.geoNoDistance'));
            setFiltro('todas');
          }
        } finally {
          setLocalizando(false);
        }
      },
      (err) => {
        setLocalizando(false);
        setFiltro('todas');
        toast.error(
          err.code === err.PERMISSION_DENIED
            ? t('listaClinicas.geoDenied')
            : t('listaClinicas.geoFail')
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const escolherFiltro = (f: Filtro) => {
    if (f === 'favoritas' && !isAuthenticated) {
      pedirLogin('favoritas');
      return;
    }
    if (f === 'proximas') {
      if (filtro !== 'proximas') buscarPorProximidade();
      return;
    }
    setFiltro(f);
  };

  const alternarFavorita = async (c: ClinicaModel) => {
    if (!isAuthenticated) {
      pedirLogin();
      return;
    }
    const marcar = !favoritas.includes(c.id);
    const antes = favoritas;
    queryClient.setQueryData<string[]>(chaveFavoritas, marcar ? [...antes, c.id] : antes.filter((id) => id !== c.id));
    try {
      await clinicasRepo.favoritar(c.id, marcar);
    } catch (e) {
      queryClient.setQueryData<string[]>(chaveFavoritas, antes);
      toast.error(humanizeError(e, t('listaClinicas.favoritarErro')));
    }
  };

  const termo = normalizar(search.trim());
  const filtered = clinicas.filter((c) => {
    if (filtro === 'favoritas' && !favoritas.includes(c.id)) return false;
    if (!termo) return true;
    return [c.nomeComercial, c.cidade, c.uf, c.endereco, c.bairro, c.descricao, vitrine[c.id]?.servicos]
      .some((campo) => normalizar(campo ?? '').includes(termo));
  });

  const porDistancia = (a: ClinicaModel, b: ClinicaModel) => {
    const da = distancias[a.id];
    const db = distancias[b.id];
    if (da == null && db == null) return 0;
    if (da == null) return 1;
    if (db == null) return -1;
    return da - db;
  };
  const porNota = (a: ClinicaModel, b: ClinicaModel) => {
    const na = notaParaOrdenar(vitrine[a.id]);
    const nb = notaParaOrdenar(vitrine[b.id]);
    if (nb !== na) return nb - na;
    return (vitrine[b.id]?.avaliacoes ?? 0) - (vitrine[a.id]?.avaliacoes ?? 0);
  };

  const displayed =
    filtro === 'proximas' && !localizando
      ? [...filtered].sort(porDistancia)
      : filtro === 'avaliadas'
        ? [...filtered].sort(porNota)
        : filtered;

  const handlePick = async (c: ClinicaModel) => {
    await setFromSlug(c.slug);
    navigate(`/c/${c.slug}`);
  };

  const buscar = (e: React.FormEvent) => {
    e.preventDefault();
    // A lista já filtra ao digitar: o botão fecha o teclado e leva aos resultados.
    campoRef.current?.blur();
    resultadosRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const saudacao = isAuthenticated && primeiroNome(userNome)
    ? `${t('profissional.home.hello')}, ${primeiroNome(userNome)}`
    : t('listaClinicas.findClinic');

  const um = displayed.length === 1;
  const filtros: { valor: Filtro; rotulo: string; icone: ReactNode }[] = [
    { valor: 'todas', rotulo: t('listaClinicas.allClinics'), icone: <MapPin className="h-4 w-4" aria-hidden /> },
    {
      valor: 'proximas',
      rotulo: localizando ? t('listaClinicas.locating') : t('listaClinicas.filtroProximas'),
      icone: localizando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <MapPin className="h-4 w-4" aria-hidden />,
    },
    { valor: 'avaliadas', rotulo: t('listaClinicas.filtroAvaliadas'), icone: <Star className="h-4 w-4" aria-hidden /> },
    { valor: 'favoritas', rotulo: t('listaClinicas.filtroFavoritas'), icone: <Heart className="h-4 w-4" aria-hidden /> },
  ];

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      {/*
        Topo com o fundo de folhas. Celular: de ponta a ponta, com a imagem alta.
        Tablet e computador: banner arredondado alinhado aos cartões, com a imagem larga.
      */}
      <section className="relative isolate overflow-hidden md:mx-6 md:mt-6 md:rounded-2xl lg:mx-8">
        <picture aria-hidden>
          <source media="(min-width: 768px)" srcSet="/clinicas/fundo-computador.webp" />
          <img
            src="/clinicas/fundo-celular.webp"
            alt=""
            loading="eager"
            decoding="async"
            className="absolute inset-0 -z-10 h-full w-full object-cover object-right-top"
          />
        </picture>
        {/* Funde o fim da imagem com o fundo da página. */}
        <span aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-16 bg-gradient-to-b from-transparent to-bg md:hidden" />

        <div className="mx-auto w-full max-w-3xl space-y-6 px-4 pb-8 pt-8 md:max-w-none md:px-10 md:pb-10 md:pt-12">
          <header className="max-w-[85%] md:max-w-2xl">
            <p className="eyebrow">{hojeExtenso(lang)}</p>
            <h1 className="mt-1 font-display text-3xl font-bold leading-tight text-primary md:text-5xl">{saudacao}</h1>
            <p className="mt-2 text-base text-ink-muted md:text-lg">{t('listaClinicas.subtitle')}</p>
          </header>

          <form
            role="search"
            onSubmit={buscar}
            className="concentric flex items-center gap-2 bg-bg-card shadow-card transition-shadow [--p:0.375rem] [--r:1rem] focus-within:ring-[3px] focus-within:ring-primary/15 md:max-w-4xl md:[--p:0.5rem]"
          >
            <div className="input-shell h-11 w-auto min-w-0 flex-1 border-0 bg-transparent px-2 focus-within:ring-0 max-md:[&>svg]:hidden">
              <Search aria-hidden />
              <input
                ref={campoRef}
                type="search"
                enterKeyHint="search"
                placeholder={telaLarga ? t('listaClinicas.searchPlaceholder') : t('listaClinicas.searchPlaceholderCurto')}
                aria-label={t('listaClinicas.searchPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="text-ellipsis placeholder:text-sm md:placeholder:text-sm"
              />
            </div>
            <Button type="submit" size="md" leftIcon={<Search className="h-4 w-4" aria-hidden />} className="shrink-0 px-4 md:px-5">
              {t('listaClinicas.buscar')}
            </Button>
          </form>

          <div
            role="group"
            aria-label={t('listaClinicas.filtros')}
            className="no-scrollbar fade-x -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
          >
            {filtros.map((f) => {
              const ativo = filtro === f.valor;
              return (
                <button
                  key={f.valor}
                  type="button"
                  onClick={() => escolherFiltro(f.valor)}
                  disabled={f.valor === 'proximas' && (localizando || loading)}
                  aria-pressed={ativo}
                  className={cn(
                    'inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors duration-fast disabled:opacity-70',
                    ativo
                      ? 'bg-primary text-white hover:bg-primary-600'
                      : 'bg-bg-card text-ink shadow-card hover:bg-primary/5 [&>svg]:text-accent-bright',
                  )}
                >
                  {f.icone}
                  {f.rotulo}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <div ref={resultadosRef} className="gutter mx-auto w-full max-w-3xl flex-1 scroll-mt-4 space-y-6 pb-8 pt-2 md:max-w-6xl md:pt-8">
        {isAuthenticated && <PedidosVinculoCard />}

        <p className="text-lg text-ink md:text-xl" aria-live="polite">
          {loading ? (
            '\u00a0'
          ) : (
            <>
              <strong className="font-bold text-primary">
                {um ? t('listaClinicas.countOne') : t('listaClinicas.countMany', { n: displayed.length })}
              </strong>{' '}
              {um ? t('listaClinicas.encontradaUma') : t('listaClinicas.encontradasVarias')}
            </>
          )}
        </p>

        {loading ? (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
            {[0, 1, 2].map((i) => (
              <li key={i} className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
                <Skeleton className="aspect-[2/1] w-full rounded-none" />
                <div className="space-y-2 p-5">
                  <Skeleton className="h-5 w-2/3 rounded-full" />
                  <Skeleton className="h-4 w-1/2 rounded-full" />
                </div>
              </li>
            ))}
          </ul>
        ) : displayed.length === 0 ? (
          filtro === 'favoritas' && !termo ? (
            <EmptyState
              icon={<Heart />}
              title={t('listaClinicas.semFavoritas')}
              description={t('listaClinicas.semFavoritasDesc')}
            />
          ) : (
            <EmptyState
              icon={<Building2 />}
              title={termo ? t('listaClinicas.noneFound') : t('listaClinicas.noneAvailable')}
            />
          )
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {displayed.map((c) => (
              <li key={c.id} className="flex">
                <ClinicaCartao
                  clinica={c}
                  resumo={vitrine[c.id]}
                  favorita={favoritas.includes(c.id)}
                  distanciaKm={filtro === 'proximas' ? distancias[c.id] : undefined}
                  onPick={() => handlePick(c)}
                  onFavoritar={() => alternarFavorita(c)}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/**
 * Endereço completo em duas linhas (rua, nº, bairro / cidade, UF) e, com a
 * localização, a distância.
 */
function Endereco({ clinica, distanciaKm }: { clinica: ClinicaModel; distanciaKm?: number }) {
  const t = useT();
  const { linha1, linha2 } = enderecoEmLinhas(clinica);
  return (
    <span className="flex items-start gap-1.5 text-sm text-ink-muted">
      <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0">
        {linha1 || linha2 ? (
          <>
            {linha1 && <span className="block">{linha1}</span>}
            {linha2 && <span className="block">{linha2}</span>}
          </>
        ) : (
          <span className="block">{t('listaClinicas.noAddress')}</span>
        )}
        {distanciaKm != null && (
          <span className="num mt-0.5 block font-semibold text-ink">{formatDistance(distanciaKm)}</span>
        )}
      </span>
    </span>
  );
}

/** Nota média das avaliações (ou "Sem avaliações"). */
function Nota({ resumo }: { resumo: Resumo }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  if (!resumo || resumo.nota == null || resumo.avaliacoes === 0) {
    return <span className="block text-sm text-ink-muted">{t('listaClinicas.semAvaliacoes')}</span>;
  }
  const total =
    resumo.avaliacoes === 1
      ? t('listaClinicas.avaliacaoUma')
      : t('listaClinicas.avaliacoesVarias', { n: resumo.avaliacoes });
  return (
    <span
      className="flex items-center gap-1.5 text-sm"
      aria-label={t('listaClinicas.notaLeitor', { nota: formatarNota(resumo.nota, lang), total })}
    >
      <Star className="h-4 w-4 fill-current text-accent-bright" aria-hidden />
      <span className="num font-bold text-ink">{formatarNota(resumo.nota, lang)}</span>
      <span className="text-ink-muted">({total})</span>
    </span>
  );
}

type CartaoProps = {
  clinica: ClinicaModel;
  resumo: Resumo;
  favorita: boolean;
  distanciaKm?: number;
  onPick: () => void;
  onFavoritar: () => void;
};

/**
 * Cartão da clínica (celular e computador): foto larga, coração de favoritar,
 * nome, nota e endereço. Os cartões de uma linha têm a mesma altura.
 */
function ClinicaCartao({ clinica, resumo, favorita, distanciaKm, onPick, onFavoritar }: CartaoProps) {
  const t = useT();
  const fotoUrl = clinica.capaUrl ?? clinica.logoUrl ?? null;
  return (
    <article className="group relative flex w-full flex-col overflow-hidden rounded-2xl bg-bg-card shadow-card transition-shadow duration-base hover:shadow-elev">
      <span className="relative block aspect-[2/1] w-full overflow-hidden bg-accent/10">
        {fotoUrl ? (
          <img
            loading="lazy"
            decoding="async"
            src={fotoUrl}
            alt=""
            className="h-full w-full object-cover transition-transform duration-slow group-hover:scale-105"
          />
        ) : (
          <span
            className="grid h-full w-full place-items-center font-display text-6xl font-bold text-accent-bright"
            aria-hidden
          >
            {clinica.nomeComercial.charAt(0).toUpperCase()}
          </span>
        )}
      </span>

      <button
        type="button"
        onClick={onFavoritar}
        aria-pressed={favorita}
        aria-label={`${favorita ? t('listaClinicas.desfavoritar') : t('listaClinicas.favoritar')}: ${clinica.nomeComercial}`}
        className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full bg-bg-card text-accent-bright shadow-card transition-transform duration-fast hover:scale-105 active:scale-95"
      >
        <Heart className={cn('h-5 w-5', favorita && 'fill-current')} aria-hidden />
      </button>

      <span className="flex flex-1 items-start gap-3 p-5">
        <span className="min-w-0 flex-1 space-y-2">
          {/* O botão do nome cobre o cartão inteiro (o coração fica por cima). */}
          <button
            type="button"
            onClick={onPick}
            className="block text-left font-display text-xl font-bold leading-snug text-primary after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-primary/40"
          >
            {clinica.nomeComercial}
          </button>
          <Nota resumo={resumo} />
          <Endereco clinica={clinica} distanciaKm={distanciaKm} />
        </span>
        <ChevronRight
          className="mt-1 h-5 w-5 shrink-0 text-accent-bright transition-transform duration-fast group-hover:translate-x-0.5"
          aria-hidden
        />
      </span>
    </article>
  );
}
