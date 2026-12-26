import { apagarLocal, gravarLocal, lerLocal } from './armazenamento';

/**
 * Rascunho de formulário longo (T-29): fica só neste navegador, separado por
 * conta e clínica, some ao salvar, ao sair da conta e depois de um dia. São
 * dados de saúde: nada disso vai para outro lugar.
 */
const PREFIXO = 'lembre:rascunho:';
const VALIDADE_MS = 24 * 60 * 60 * 1000;

interface Guardado {
  em: number;
  /** O que estava salvo no banco quando o rascunho começou. */
  base: string;
  valor: unknown;
}

export const chaveRascunho = (userId: string, clinicaId: string | null, tela: string) =>
  `${PREFIXO}${userId}:${clinicaId ?? '-'}:${tela}`;

const abrir = (chave: string): Guardado | null => {
  try {
    return JSON.parse(lerLocal(chave) ?? 'null') as Guardado | null;
  } catch {
    return null;
  }
};

export function guardarRascunho(chave: string, base: string, valor: unknown): void {
  gravarLocal(chave, JSON.stringify({ em: Date.now(), base, valor } satisfies Guardado));
}

/**
 * `mudou`: o que está no banco já não é o que estava quando o rascunho começou.
 * Trazer o texto velho apagaria o novo, então ele é descartado.
 */
export function lerRascunho(chave: string, base: string): { valor: unknown } | 'mudou' | null {
  const r = abrir(chave);
  if (!r) return null;
  if (Date.now() - r.em > VALIDADE_MS) {
    apagarLocal(chave);
    return null;
  }
  if (r.base !== base) {
    apagarLocal(chave);
    return 'mudou';
  }
  return { valor: r.valor };
}

export const apagarRascunho = (chave: string) => apagarLocal(chave);

const todos = (): string[] => {
  try {
    return Object.keys(window.localStorage).filter((k) => k.startsWith(PREFIXO));
  } catch {
    return [];
  }
};

/** Ao sair da conta: nada digitado fica para quem usar o aparelho depois. */
export const apagarRascunhos = () => todos().forEach(apagarLocal);

/** Ao abrir o app: tira os que passaram de um dia. */
export function limparRascunhosVencidos(): void {
  for (const k of todos()) if (Date.now() - (abrir(k)?.em ?? 0) > VALIDADE_MS) apagarLocal(k);
}
