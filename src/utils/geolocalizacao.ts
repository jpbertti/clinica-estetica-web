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

/** Posição aproximada pela internet (a Vercel sabe a cidade pelo IP; ver api/geo.ts). */
async function pelaInternet(buscar: typeof fetch): Promise<Coord | null> {
  try {
    const res = await buscar('/api/geo', { signal: AbortSignal.timeout(5_000) });
    if (!res.ok || res.status === 204) return null;
    const d = (await res.json()) as { lat?: unknown; lng?: unknown };
    const lat = Number(d.lat);
    const lng = Number(d.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  } catch {
    return null;
  }
}

export type Posicao = Coord & { aproximada?: true };

/**
 * Posição da pessoa, para ordenar clínicas por distância (precisão de bairro basta).
 *
 * 1. Sem GPS (Wi-Fi/rede): rápida e funciona no computador.
 * 2. Se o navegador não responder (comum no Windows com a localização do sistema
 *    desligada), a posição aproximada pela internet, que basta para a cidade.
 * 3. Por último, uma vez com GPS.
 * Permissão negada não insiste nem busca pela internet.
 */
export async function obterPosicao(
  geo: Geolocation | undefined = typeof navigator !== 'undefined' ? navigator.geolocation : undefined,
  buscar: typeof fetch = (...a) => fetch(...a),
): Promise<Posicao> {
  const comoCoord = (p: GeolocationPosition): Coord => ({ lat: p.coords.latitude, lng: p.coords.longitude });
  if (geo) {
    try {
      return comoCoord(await pedir(geo, { enableHighAccuracy: false, maximumAge: 10 * 60_000, timeout: 10_000 }));
    } catch (e) {
      if (codigo(e) === 1) throw new ErroLocalizacao('negada');
    }
  }
  const aprox = await pelaInternet(buscar);
  if (aprox) return { ...aprox, aproximada: true };
  if (!geo) throw new ErroLocalizacao('sem-suporte');
  try {
    return comoCoord(await pedir(geo, { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 }));
  } catch (e) {
    const c = codigo(e);
    throw new ErroLocalizacao(c === 1 ? 'negada' : c === 3 ? 'demorou' : 'indisponivel');
  }
}

type EnderecoClinica = {
  endereco?: string | null;
  rua?: string | null;
  numero?: string | null;
  cidade?: string | null;
  uf?: string | null;
};

/**
 * Consultas ao Nominatim para o endereço de uma clínica, da mais precisa à mais
 * geral: rua com número, só a rua, só a cidade. Usa os campos separados: o
 * endereço montado ("Rua X, 10 - Bairro - Cidade - UF") somado à cidade e à UF
 * confundia o serviço ("São Paulo - SP, São Paulo, SP" caía no interior).
 */
export function consultasDoEndereco(c: EnderecoClinica): string[] {
  const limpo = (v?: string | null) => (v ?? '').trim();
  const rua = limpo(c.rua);
  const numero = limpo(c.numero);
  const local = [limpo(c.cidade), limpo(c.uf)].filter(Boolean).join(', ');
  const com = (...partes: string[]) => `${[...partes.filter(Boolean), local].filter(Boolean).join(', ')}, Brasil`;
  const consultas: string[] = [];
  if (rua && numero) consultas.push(com(rua, numero));
  if (rua) consultas.push(com(rua));
  if (local) consultas.push(com());
  if (consultas.length === 0 && limpo(c.endereco)) consultas.push(`${limpo(c.endereco)}, Brasil`);
  return [...new Set(consultas)];
}

// v3: a v2 guardou coordenadas erradas das consultas antigas.
const GEO_CACHE = 'lembre:geo:v3';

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
