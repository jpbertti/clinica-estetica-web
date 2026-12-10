import { gravarLocal } from '@/lib/armazenamento';

export type Coord = { lat: number; lng: number };

/** Distância em km entre dois pontos (fórmula de haversine). */
export function haversineKm(a: Coord, b: Coord): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export type MotivoFalha = 'negada' | 'indisponivel' | 'demorou' | 'sem-suporte';

export class ErroLocalizacao extends Error {
  constructor(public readonly motivo: MotivoFalha) {
    super(`localizacao: ${motivo}`);
  }
}

function pedir(geo: Geolocation, opcoes: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((ok, erro) => geo.getCurrentPosition(ok, erro, opcoes));
}

const codigo = (e: unknown) => (e as GeolocationPositionError | undefined)?.code;

/**
 * Posição da pessoa, para ordenar clínicas por distância (precisão de bairro basta).
 *
 * 1ª tentativa sem GPS (Wi-Fi/rede): rápida e funciona no computador. Pedir GPS
 * logo de cara fazia o computador e o celular dentro de casa estourarem o tempo.
 * Se a rápida falhar, tenta uma vez com GPS. Permissão negada não insiste.
 */
export async function obterPosicao(
  geo: Geolocation | undefined = typeof navigator !== 'undefined' ? navigator.geolocation : undefined,
): Promise<Coord> {
  if (!geo) throw new ErroLocalizacao('sem-suporte');
  const comoCoord = (p: GeolocationPosition): Coord => ({ lat: p.coords.latitude, lng: p.coords.longitude });
  try {
    return comoCoord(await pedir(geo, { enableHighAccuracy: false, maximumAge: 10 * 60_000, timeout: 15_000 }));
  } catch (e) {
    if (codigo(e) === 1) throw new ErroLocalizacao('negada');
  }
  try {
    return comoCoord(await pedir(geo, { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 }));
  } catch (e) {
    const c = codigo(e);
    throw new ErroLocalizacao(c === 1 ? 'negada' : c === 3 ? 'demorou' : 'indisponivel');
  }
}

const GEO_CACHE = 'lembre:geo:v2';

function lerGeoCache(): Record<string, Coord | null> {
  try {
    return JSON.parse(localStorage.getItem(GEO_CACHE) ?? '{}');
  } catch {
    return {};
  }
}

/** Já sabe a resposta para este endereço (sem ir à rede)? */
export const geocodificadoNoCache = (query: string) => query in lerGeoCache();

/**
 * Converte um endereço em coordenadas via Nominatim (OpenStreetMap), sem chave de API.
 * Guarda o resultado no navegador (endereço de clínica quase não muda). Só guarda
 * resposta boa do serviço: um 429 (excesso de consultas) ou um erro não pode ficar
 * gravado como "endereço sem localização". Desiste em 8s.
 */
export async function geocodificar(query: string, buscar: typeof fetch = fetch): Promise<Coord | null> {
  const cache = lerGeoCache();
  if (query in cache) return cache[query];
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`;
    const res = await buscar(url, {
      headers: { 'Accept-Language': 'pt-BR' },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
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
