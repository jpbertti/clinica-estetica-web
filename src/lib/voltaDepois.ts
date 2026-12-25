import { apagarLocal, gravarLocal, lerLocal } from '@/lib/armazenamento';

/**
 * Ponto da reserva em que a cliente parou para criar a conta (T-31). O link que
 * confirma o e-mail abre em outra aba, então o `state` da navegação se perde: o
 * destino fica no navegador por um dia e vale para o primeiro login.
 */
const CHAVE = 'lembre:volta-depois';
const VALIDADE_MS = 24 * 60 * 60 * 1000;

export interface VoltaDepois {
  from: string;
  fromState?: unknown;
}

/**
 * O último destino lido nesta aba. Entrar numa aba entra em todas: a outra pode
 * chegar à reserva e apagar o guardado enquanto esta ainda está indo.
 */
let nestaAba: string | null = null;

/** Só caminhos do próprio app. */
const caminhoValido = (v: unknown): v is string => typeof v === 'string' && /^\/(?![/\\])/.test(v);

export function guardarVolta(volta: { from?: string; fromState?: unknown }): void {
  if (!caminhoValido(volta.from)) return;
  nestaAba = JSON.stringify({ from: volta.from, fromState: volta.fromState, ate: Date.now() + VALIDADE_MS });
  gravarLocal(CHAVE, nestaAba);
}

export function lerVolta(): VoltaDepois | null {
  try {
    nestaAba = lerLocal(CHAVE) ?? nestaAba;
    const v = JSON.parse(nestaAba ?? 'null') as { from?: unknown; fromState?: unknown; ate?: unknown } | null;
    if (!v || !caminhoValido(v.from) || typeof v.ate !== 'number' || v.ate < Date.now()) return null;
    return { from: v.from, fromState: v.fromState };
  } catch {
    return null;
  }
}

/** Já chegou (ou não vai mais). Só depois de chegar: antes disso o guard das rotas ainda lê o destino. */
export function esquecerVolta(): void {
  nestaAba = null;
  apagarLocal(CHAVE);
}
