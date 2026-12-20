import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ErroLocalizacao, consultasDoEndereco, geocodificar, haversineKm, obterPosicao } from './geolocalizacao';

// O jsdom do Vitest não traz localStorage: um em memória basta.
const guardado = new Map<string, string>();
Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => void guardado.set(k, v),
    removeItem: (k: string) => void guardado.delete(k),
    clear: () => guardado.clear(),
  },
});

/** GeolocationPositionError: 1 negada, 2 indisponível, 3 demorou. */
const falha = (code: number) => ({ code, message: 'x', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
const posicao = { coords: { latitude: -23.5, longitude: -46.6 } } as GeolocationPosition;

/** Geolocation falsa: cada chamada usa a próxima resposta da fila. */
function geoCom(...respostas: Array<'ok' | number>) {
  const chamadas: PositionOptions[] = [];
  const geo = {
    getCurrentPosition: (ok: PositionCallback, erro: PositionErrorCallback, opts: PositionOptions) => {
      chamadas.push(opts);
      const r = respostas.shift();
      if (r === 'ok') ok(posicao);
      else erro(falha(r ?? 2) as GeolocationPositionError);
    },
  } as unknown as Geolocation;
  return { geo, chamadas };
}

describe('obterPosicao', () => {
  it('pede primeiro a localização rápida (rede), sem exigir GPS', async () => {
    const { geo, chamadas } = geoCom('ok');
    await expect(obterPosicao(geo)).resolves.toEqual({ lat: -23.5, lng: -46.6 });
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].enableHighAccuracy).toBe(false);
    expect(chamadas[0].maximumAge).toBeGreaterThan(0);
  });

  it('se a rápida falhar ou demorar, tenta de novo com GPS', async () => {
    const { geo, chamadas } = geoCom(3, 'ok');
    await expect(obterPosicao(geo)).resolves.toEqual({ lat: -23.5, lng: -46.6 });
    expect(chamadas.map((c) => c.enableHighAccuracy)).toEqual([false, true]);
  });

  it('permissão negada não insiste', async () => {
    const { geo, chamadas } = geoCom(1);
    await expect(obterPosicao(geo)).rejects.toMatchObject({ motivo: 'negada' });
    expect(chamadas).toHaveLength(1);
  });

  it('diz por que falhou: indisponível ou demorou', async () => {
    await expect(obterPosicao(geoCom(2, 2).geo)).rejects.toMatchObject({ motivo: 'indisponivel' });
    await expect(obterPosicao(geoCom(2, 3).geo)).rejects.toMatchObject({ motivo: 'demorou' });
  });

  it('aparelho sem geolocalização', async () => {
    const erro = await obterPosicao(undefined).catch((e) => e);
    expect(erro).toBeInstanceOf(ErroLocalizacao);
    expect(erro.motivo).toBe('sem-suporte');
  });
});

describe('geocodificar', () => {
  beforeEach(() => localStorage.clear());

  const resposta = (status: number, corpo: unknown) =>
    Promise.resolve(new Response(JSON.stringify(corpo), { status }));

  it('converte o endereço e guarda no navegador', async () => {
    const buscar = vi.fn(() => resposta(200, [{ lat: '-23.55', lon: '-46.63' }]));
    expect(await geocodificar('Rua A, São Paulo', buscar)).toEqual({ lat: -23.55, lng: -46.63 });
    expect(await geocodificar('Rua A, São Paulo', buscar)).toEqual({ lat: -23.55, lng: -46.63 });
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it('erro do serviço (ex.: 429 por excesso) não fica guardado como "sem endereço"', async () => {
    const buscar = vi.fn()
      .mockImplementationOnce(() => resposta(429, { error: 'Too many requests' }))
      .mockImplementationOnce(() => resposta(200, [{ lat: '-23.55', lon: '-46.63' }]));
    expect(await geocodificar('Rua B, São Paulo', buscar)).toBeNull();
    expect(await geocodificar('Rua B, São Paulo', buscar)).toEqual({ lat: -23.55, lng: -46.63 });
  });

  it('endereço que o serviço não acha fica guardado (não pergunta de novo)', async () => {
    const buscar = vi.fn(() => resposta(200, []));
    expect(await geocodificar('Lugar nenhum', buscar)).toBeNull();
    expect(await geocodificar('Lugar nenhum', buscar)).toBeNull();
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it('rede fora: null, sem quebrar', async () => {
    const buscar = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await geocodificar('Rua C', buscar)).toBeNull();
  });
});

describe('haversineKm', () => {
  it('São Paulo → Rio dá uns 360 km', () => {
    const km = haversineKm({ lat: -23.55, lng: -46.63 }, { lat: -22.91, lng: -43.17 });
    expect(km).toBeGreaterThan(340);
    expect(km).toBeLessThan(380);
  });
});

describe('consultasDoEndereco', () => {
  it('rua com número, depois só a rua, depois a cidade: sem repetir a cidade nem os traços do endereço montado', () => {
    expect(
      consultasDoEndereco({
        endereco: 'Avenida Paulista, 1500 - Bela Vista - São Paulo - SP',
        rua: 'Avenida Paulista',
        numero: '1500',
        cidade: 'São Paulo',
        uf: 'SP',
      }),
    ).toEqual([
      'Avenida Paulista, 1500, São Paulo, SP, Brasil',
      'Avenida Paulista, São Paulo, SP, Brasil',
      'São Paulo, SP, Brasil',
    ]);
  });

  it('só a cidade (o endereço montado "São Paulo - SP" levava ao interior)', () => {
    expect(consultasDoEndereco({ endereco: 'São Paulo - SP', rua: null, numero: null, cidade: 'São Paulo', uf: 'SP' })).toEqual([
      'São Paulo, SP, Brasil',
    ]);
  });

  it('cadastro antigo, só com o endereço em texto: usa o texto', () => {
    expect(consultasDoEndereco({ endereco: 'Rua das Flores, 10', rua: null, numero: null, cidade: null, uf: null })).toEqual([
      'Rua das Flores, 10, Brasil',
    ]);
  });

  it('sem nada: nenhuma consulta', () => {
    expect(consultasDoEndereco({ endereco: null, rua: null, numero: null, cidade: null, uf: null })).toEqual([]);
  });
});
