import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  Search,
  User,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { clinicasRepo } from '@/repositories/clinicas';
import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import type { ClinicaModel } from '@/types/models';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Input } from '@/components/ui/Input';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { cn } from '@/lib/cn';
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

/** Geocodifica um endereço via Nominatim (OpenStreetMap). Sem chave de API. */
async function geocodeAddress(query: string): Promise<Coord | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
      query
    )}`;
    const res = await fetch(url, { headers: { 'Accept-Language': 'pt-BR' } });
    const data = await res.json();
    if (Array.isArray(data) && data[0]) {
      return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
    }
    return null;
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
 * Lista de clínicas — acessível pela bottom nav (tab "Clínicas") tanto pra
 * visitantes quanto pra clientes logados. Rotas que exigem login (Agenda,
 * Perfil) são gated pelo RouteGuard global.
 */
export default function ClinicasListPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { isAuthenticated, userNome, userAvatarUrl } = useAuth();
  const { setFromSlug } = useClinicSelection();

  const { data: clinicas = EMPTY_CLINICAS, isLoading: loading } = useQuery({
    queryKey: ['cliente', 'clinicas-ativas'],
    queryFn: () => clinicasRepo.listAtivas(),
  });
  const [search, setSearch] = useState('');

  // Menu do usuário
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  // Autocomplete da busca
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Proximidade
  const [distancias, setDistancias] = useState<Record<string, number>>({});
  const [ordenarProximidade, setOrdenarProximidade] = useState(false);
  const [localizando, setLocalizando] = useState(false);


  const buscarPorProximidade = () => {
    if (!('geolocation' in navigator)) {
      toast.error(t('home.geoUnsupported'));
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
            toast.error(t('home.geoNoDistance'));
          }
        } finally {
          setLocalizando(false);
        }
      },
      (err) => {
        setLocalizando(false);
        toast.error(
          err.code === err.PERMISSION_DENIED
            ? t('home.geoDenied')
            : t('home.geoFail')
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
    ? `${t('prof.home.hello')}, ${primeiroNome(userNome)}`
    : t('home.findClinic');

  return (
    <div>
      {/* Barra superior: marca Vellora à esquerda + ações à direita */}
      <div className="mb-6 flex items-center justify-between gap-3">
        <img src="/vellora_escrito.png" alt="Vellora" className="h-7 w-auto md:h-8" />

        <div className="flex items-center gap-2">
          {isAuthenticated ? (
            <>
              <LanguageSwitcher compact />
              <div className="relative" ref={userMenuRef}>
                <button
                  onClick={() => setUserMenuOpen((v) => !v)}
                  className="flex items-center gap-2 rounded-full bg-white py-1 pl-1 pr-3 shadow-card transition hover:shadow-elev"
                >
                  <span className="h-8 w-8 shrink-0 overflow-hidden rounded-full border border-divider">
                    {userAvatarUrl ? (
                      <img src={userAvatarUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center bg-soft-green">
                        <User className="h-4 w-4 text-primary" />
                      </span>
                    )}
                  </span>
                  <span className="hidden max-w-[140px] truncate text-sm font-semibold text-primary sm:block">
                    {userNome ?? t('home.myAccount')}
                  </span>
                  <ChevronDown
                    className={cn(
                      'h-4 w-4 text-ink-muted transition-transform',
                      userMenuOpen && 'rotate-180'
                    )}
                  />
                </button>

                {userMenuOpen && (
                  <div className="absolute right-0 top-full z-30 mt-2 w-52 overflow-hidden rounded-xl bg-white py-1 shadow-elev">
                    <UserMenuItem
                      icon={<User className="h-4 w-4" />}
                      label={t('nav.perfil')}
                      onClick={() => {
                        setUserMenuOpen(false);
                        navigate('/perfil');
                      }}
                    />
                    <UserMenuItem
                      icon={<CalendarDays className="h-4 w-4" />}
                      label={t('nav.agendamentos')}
                      onClick={() => {
                        setUserMenuOpen(false);
                        navigate('/agenda');
                      }}
                    />
                    <div className="my-1 border-t border-divider" />
                    <UserMenuItem
                      icon={<LogOut className="h-4 w-4" />}
                      label={t('common.sair')}
                      danger
                      onClick={() => {
                        setUserMenuOpen(false);
                        navigate('/confirmacao-logout');
                      }}
                    />
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Desktop: "Cadastre sua clínica" antes do idioma e do Entrar */}
              <Link
                to="/cadastro-clinica"
                className="hidden text-sm font-semibold text-primary hover:underline sm:inline"
              >
                {t('auth.login.registerClinic')} →
              </Link>
              <LanguageSwitcher />
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white shadow-card hover:bg-primary-600"
              >
                <LogIn className="h-4 w-4" />
                {t('auth.login.submit')}
              </Link>
            </>
          )}
        </div>
      </div>

      <header className="mb-6">
        <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-accent">
          {hojeExtenso(lang)}
        </p>
        <h1 className="mt-1 font-display text-3xl font-bold leading-tight text-primary md:text-4xl">
          {saudacao}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          {t('home.subtitle')}
        </p>
      </header>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1" ref={searchRef}>
          <Input
            leftIcon={<Search className="h-4 w-4" />}
            placeholder={t('home.searchPlaceholder')}
            value={search}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setSearch(e.target.value);
              setSearchOpen(true);
            }}
          />

          {searchOpen && !loading && clinicas.length > 0 && (
            <div className="absolute left-0 right-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-xl border border-divider bg-white py-1 shadow-elev">
              <p className="px-4 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                {search.trim() ? t('home.results') : t('home.allClinics')}
              </p>
              {filtered.length === 0 ? (
                <p className="px-4 py-4 text-sm text-ink-muted">
                  {t('home.noneFoundFor')} “{search.trim()}”.
                </p>
              ) : (
                filtered.slice(0, 8).map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      setSearchOpen(false);
                      handlePick(c);
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-bg"
                  >
                    <span className="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-divider bg-soft-green">
                      {c.capaUrl || c.logoUrl ? (
                        <img
                          src={(c.capaUrl ?? c.logoUrl) as string}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center font-display text-base font-bold text-primary">
                          {c.nomeComercial.charAt(0).toUpperCase()}
                        </span>
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-primary">
                        {c.nomeComercial}
                      </span>
                      {(c.cidade || c.uf) && (
                        <span className="block truncate text-xs text-ink-muted">
                          {[c.cidade, c.uf].filter(Boolean).join(', ')}
                        </span>
                      )}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
        <button
          onClick={buscarPorProximidade}
          disabled={localizando || loading}
          className={cn(
            'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-bold shadow-card transition disabled:opacity-60',
            ordenarProximidade
              ? 'border-primary bg-primary text-white hover:bg-primary-600'
              : 'border-divider bg-white text-primary hover:border-primary/40'
          )}
        >
          {localizando ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Navigation className="h-4 w-4" />
          )}
          {localizando ? t('home.locating') : t('home.nearMe')}
        </button>
      </div>

      {ordenarProximidade && !localizando && (
        <div className="mb-4 flex items-center gap-2 text-xs text-ink-muted">
          <Navigation className="h-3 w-3 text-primary" />
          <span>{t('home.sortedNearby')}</span>
          <button
            onClick={() => setOrdenarProximidade(false)}
            className="font-semibold text-primary hover:underline"
          >
            {t('home.defaultOrder')}
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : displayed.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-10 w-10" />}
          title={search.trim() ? t('home.noneFound') : t('home.noneAvailable')}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {displayed.map((c) => (
            <ClinicaCard
              key={c.id}
              clinica={c}
              distanciaKm={distancias[c.id]}
              onPick={() => handlePick(c)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-card">
      <div className="aspect-[16/9] w-full animate-pulse bg-divider/40" />
      <div className="space-y-2 p-4">
        <div className="h-5 w-2/3 animate-pulse rounded bg-divider/40" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-divider/40" />
      </div>
    </div>
  );
}

function UserMenuItem({
  icon,
  label,
  onClick,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold transition-colors hover:bg-bg',
        danger ? 'text-status-error' : 'text-primary'
      )}
    >
      <span className={danger ? 'text-status-error' : 'text-accent'}>{icon}</span>
      {label}
    </button>
  );
}

function ClinicaCard({
  clinica,
  distanciaKm,
  onPick,
}: {
  clinica: ClinicaModel;
  distanciaKm?: number;
  onPick: () => void;
}) {
  const t = useT();
  const localizacao =
    clinica.endereco ||
    [clinica.cidade, clinica.uf].filter(Boolean).join(', ') ||
    null;

  const fotoUrl = clinica.capaUrl ?? clinica.logoUrl ?? null;

  return (
    <button
      onClick={onPick}
      className="clinic-card group flex flex-col overflow-hidden rounded-2xl bg-white text-left shadow-card transition-all hover:shadow-elev active:scale-[.99]"
    >
      {/* ===== MOBILE: foto redonda + nome/descrição/endereço + seta ===== */}
      <div className="flex w-full items-center gap-3 p-3 md:hidden">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-divider bg-soft-green">
          {fotoUrl ? (
            <img src={fotoUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="font-display text-2xl font-bold text-primary">
              {clinica.nomeComercial.charAt(0).toUpperCase()}
            </span>
          )}
        </span>

        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-lg font-bold leading-tight text-primary">
            {clinica.nomeComercial}
          </h2>
          {clinica.descricao && (
            <p className="mt-0.5 line-clamp-1 text-xs text-ink-muted/80">{clinica.descricao}</p>
          )}
          {localizacao ? (
            <p className="mt-1 flex items-start gap-1.5 text-xs text-ink-muted">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
              <span className="line-clamp-1">{localizacao}</span>
            </p>
          ) : (
            <p className="mt-1 text-xs text-ink-muted/70">{t('home.noAddress')}</p>
          )}
          {distanciaKm != null && (
            <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-primary">
              <Navigation className="h-3 w-3" />
              {formatDistance(distanciaKm)}
            </span>
          )}
        </div>

        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-primary transition-all group-hover:bg-soft-green group-hover:translate-x-0.5">
          <ChevronRight className="h-5 w-5" />
        </span>
      </div>

      {/* ===== DESKTOP: imagem com nome sobreposto + conteúdo ===== */}
      <div className="hidden md:flex md:flex-1 md:flex-col">
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-soft-green">
          {clinica.capaUrl ? (
            <img
              src={clinica.capaUrl}
              alt=""
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : clinica.logoUrl ? (
            <div className="flex h-full w-full items-center justify-center">
              <img src={clinica.logoUrl} alt="" className="h-20 w-20 object-contain" />
            </div>
          ) : (
            <div className="flex h-full w-full items-center justify-center text-primary">
              <Building2 className="h-12 w-12" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-transparent" />

          {distanciaKm != null && (
            <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-primary shadow-sm backdrop-blur">
              <Navigation className="h-3 w-3" />
              {formatDistance(distanciaKm)}
            </span>
          )}

          <h2 className="absolute inset-x-4 bottom-3 font-display text-xl font-bold leading-tight text-white drop-shadow">
            {clinica.nomeComercial}
          </h2>
        </div>

        <div className="flex flex-1 items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            {localizacao ? (
              <p className="flex items-start gap-1.5 text-sm text-ink-muted">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                <span className="line-clamp-2">{localizacao}</span>
              </p>
            ) : (
              <p className="text-sm text-ink-muted/70">{t('home.noAddress')}</p>
            )}
            {clinica.descricao && (
              <p className="mt-1.5 line-clamp-1 text-xs text-ink-muted/80">{clinica.descricao}</p>
            )}
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-primary transition-all group-hover:bg-soft-green group-hover:translate-x-0.5">
            <ChevronRight className="h-5 w-5" />
          </span>
        </div>
      </div>
    </button>
  );
}
