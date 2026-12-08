import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { PedidosVinculoCard } from '@/components/common/PedidosVinculoCard';
import {
  Building2,
  ChevronRight,
  Loader2,
  MapPin,
  Navigation,
  Search,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { clinicasRepo } from '@/repositories/clinicas';
import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import type { ClinicaModel } from '@/types/models';
import { Skeleton } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/common/EmptyState';
import { Input } from '@/components/ui/Input';
import { cn } from '@/lib/cn';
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

const GEO_CACHE = 'vellora:geo:v1';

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

/**
 * Lista de clínicas, acessível pela bottom nav (tab "Clínicas") tanto pra
 * visitantes quanto pra clientes logados. Rotas que exigem login (Agenda,
 * Perfil) são gated pelo RouteGuard global.
 */
export default function ClinicasListPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { isAuthenticated, userNome } = useAuth();
  const { setFromSlug } = useClinicSelection();

  const { data: clinicas = EMPTY_CLINICAS, isLoading: loading } = useQuery({
    queryKey: ['cliente', 'clinicas-ativas'],
    queryFn: () => clinicasRepo.listAtivas(),
  });
  // A busca filtra a própria lista enquanto se digita.
  const [search, setSearch] = useState('');

  // Proximidade
  const [distancias, setDistancias] = useState<Record<string, number>>({});
  const [ordenarProximidade, setOrdenarProximidade] = useState(false);
  const [localizando, setLocalizando] = useState(false);

  const buscarPorProximidade = () => {
    if (!('geolocation' in navigator)) {
      toast.error(t('listaClinicas.geoUnsupported'));
      return;
    }
    setLocalizando(true);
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
          setOrdenarProximidade(true);
          if (Object.keys(map).length === 0) {
            toast.error(t('listaClinicas.geoNoDistance'));
          }
        } finally {
          setLocalizando(false);
        }
      },
      (err) => {
        setLocalizando(false);
        toast.error(
          err.code === err.PERMISSION_DENIED
            ? t('listaClinicas.geoDenied')
            : t('listaClinicas.geoFail')
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const filtered = clinicas.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.nomeComercial.toLowerCase().includes(q) ||
      (c.cidade ?? '').toLowerCase().includes(q) ||
      (c.endereco ?? '').toLowerCase().includes(q) ||
      (c.descricao ?? '').toLowerCase().includes(q)
    );
  });

  const displayed = ordenarProximidade
    ? [...filtered].sort((a, b) => {
        const da = distancias[a.id];
        const db = distancias[b.id];
        if (da == null && db == null) return 0;
        if (da == null) return 1;
        if (db == null) return -1;
        return da - db;
      })
    : filtered;

  const handlePick = async (c: ClinicaModel) => {
    await setFromSlug(c.slug);
    navigate(`/c/${c.slug}`);
  };

  const saudacao = isAuthenticated && primeiroNome(userNome)
    ? `${t('profissional.home.hello')}, ${primeiroNome(userNome)}`
    : t('listaClinicas.findClinic');

  const contagem = ordenarProximidade
    ? t('listaClinicas.sortedShort')
    : displayed.length === 1
      ? t('listaClinicas.countOne')
      : t('listaClinicas.countMany', { n: displayed.length });

  // Toque em "Perto de mim" já ordenado volta para a ordem padrão.
  const alternarProximidade = () => {
    if (ordenarProximidade) setOrdenarProximidade(false);
    else buscarPorProximidade();
  };

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      {/* Celular: coluna de leitura. Computador: largura para a grade de cartões com foto. */}
      <div className="gutter mx-auto w-full max-w-3xl flex-1 space-y-6 pb-8 pt-6 md:max-w-6xl">
        <header>
          <p className="eyebrow">{hojeExtenso(lang)}</p>
          <h1 className="mt-1 font-display text-3xl font-bold leading-tight text-primary md:text-4xl">{saudacao}</h1>
          <p className="mt-1 text-base text-ink-muted">{t('listaClinicas.subtitle')}</p>
        </header>

        {isAuthenticated && <PedidosVinculoCard />}

        <div className="space-y-3">
          <Input
            leftIcon={<Search className="h-4 w-4" />}
            placeholder={t('listaClinicas.searchPlaceholder')}
            aria-label={t('listaClinicas.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-ink-muted" aria-live="polite">
              {loading ? '\u00a0' : contagem}
            </p>
            <button
              type="button"
              onClick={alternarProximidade}
              disabled={localizando || loading}
              aria-pressed={ordenarProximidade}
              className={cn(
                'inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors duration-fast disabled:opacity-60',
                ordenarProximidade
                  ? 'bg-primary text-white hover:bg-primary-600'
                  : 'bg-bg-card text-primary shadow-card hover:bg-primary/5',
              )}
            >
              {localizando ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Navigation className="h-4 w-4" aria-hidden />
              )}
              {localizando ? t('listaClinicas.locating') : t('listaClinicas.nearMe')}
            </button>
          </div>
        </div>

        {loading ? (
          <>
            <div className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card md:hidden">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-4 px-5 py-4">
                  <Skeleton className="h-14 w-14 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-44 rounded-full" />
                    <Skeleton className="h-3 w-28 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden gap-6 md:grid md:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
                  <Skeleton className="aspect-[4/3] w-full rounded-none" />
                  <div className="space-y-2 p-5">
                    <Skeleton className="h-5 w-2/3 rounded-full" />
                    <Skeleton className="h-4 w-1/2 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : displayed.length === 0 ? (
          <EmptyState
            icon={<Building2 />}
            title={search.trim() ? t('listaClinicas.noneFound') : t('listaClinicas.noneAvailable')}
          />
        ) : (
          <>
            <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card md:hidden">
              {displayed.map((c) => (
                <li key={c.id}>
                  <ClinicaLinha clinica={c} distanciaKm={distancias[c.id]} onPick={() => handlePick(c)} />
                </li>
              ))}
            </ul>
            <ul className="hidden gap-6 md:grid md:grid-cols-2 lg:grid-cols-3">
              {displayed.map((c) => (
                <li key={c.id} className="flex">
                  <ClinicaCartao clinica={c} distanciaKm={distancias[c.id]} onPick={() => handlePick(c)} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

type ItemProps = { clinica: ClinicaModel; distanciaKm?: number; onPick: () => void };

/**
 * Endereço completo. No computador em duas linhas (rua, nº, bairro / cidade, UF);
 * com `umaLinha` (celular) segue corrido e só quebra quando não cabe.
 */
function Endereco({
  clinica,
  distanciaKm,
  umaLinha,
}: {
  clinica: ClinicaModel;
  distanciaKm?: number;
  umaLinha?: boolean;
}) {
  const t = useT();
  const { linha1, linha2 } = enderecoEmLinhas(clinica);
  return (
    <span className="flex items-start gap-1.5 text-sm text-ink-muted">
      <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0">
        {linha1 || linha2 ? (
          umaLinha ? (
            <span className="block">{[linha1, linha2].filter(Boolean).join(', ')}</span>
          ) : (
            <>
              {linha1 && <span className="block">{linha1}</span>}
              {linha2 && <span className="block">{linha2}</span>}
            </>
          )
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

/** Celular: linha da lista com foto redonda. */
function ClinicaLinha({ clinica, distanciaKm, onPick }: ItemProps) {
  const fotoUrl = clinica.capaUrl ?? clinica.logoUrl ?? null;
  return (
    <button
      type="button"
      onClick={onPick}
      className="group flex w-full items-center gap-4 px-5 py-4 text-left transition-colors duration-fast hover:bg-bg"
    >
      {fotoUrl ? (
        <img loading="lazy" decoding="async" src={fotoUrl} alt="" className="h-14 w-14 shrink-0 self-start rounded-full object-cover" />
      ) : (
        <span
          className="grid h-14 w-14 shrink-0 place-items-center self-start rounded-full bg-accent/10 font-display text-2xl font-bold text-accent-bright"
          aria-hidden
        >
          {clinica.nomeComercial.charAt(0).toUpperCase()}
        </span>
      )}

      <span className="min-w-0 flex-1 space-y-1">
        <span className="block font-display text-lg font-bold leading-snug text-primary">{clinica.nomeComercial}</span>
        <Endereco clinica={clinica} distanciaKm={distanciaKm} umaLinha />
      </span>

      <ChevronRight
        className="h-5 w-5 shrink-0 text-accent-bright transition-transform duration-fast group-hover:translate-x-0.5"
        aria-hidden
      />
    </button>
  );
}

/** Computador: cartão com a foto grande da clínica. */
function ClinicaCartao({ clinica, distanciaKm, onPick }: ItemProps) {
  const fotoUrl = clinica.capaUrl ?? clinica.logoUrl ?? null;
  return (
    <button
      type="button"
      onClick={onPick}
      className="group flex w-full flex-col overflow-hidden rounded-2xl bg-bg-card text-left shadow-card transition-shadow duration-base hover:shadow-elev"
    >
      <span className="relative block aspect-[4/3] w-full overflow-hidden bg-accent/10">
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
            className="grid h-full w-full place-items-center font-display text-7xl font-bold text-accent-bright"
            aria-hidden
          >
            {clinica.nomeComercial.charAt(0).toUpperCase()}
          </span>
        )}
      </span>

      <span className="flex flex-1 items-start gap-3 p-5">
        <span className="min-w-0 flex-1 space-y-2">
          <span className="block font-display text-xl font-bold leading-snug text-primary">{clinica.nomeComercial}</span>
          <Endereco clinica={clinica} distanciaKm={distanciaKm} />
        </span>
        <ChevronRight
          className="mt-1 h-5 w-5 shrink-0 text-accent-bright transition-transform duration-fast group-hover:translate-x-0.5"
          aria-hidden
        />
      </span>
    </button>
  );
}