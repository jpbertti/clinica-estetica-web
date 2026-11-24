/**
 * Core Web Vitals de quem usa o app de verdade (item 30).
 *
 * Mede LCP, CLS, INP, FCP e TTFB com o PerformanceObserver do próprio navegador
 * (sem biblioteca) e manda um evento `web_vitals` por visita, quando a pessoa
 * esconde ou sai da página. Vai pelo `track`, então só sai com o consentimento
 * de cookies, igual aos outros eventos.
 *
 * Bom / precisa melhorar / ruim (web.dev): LCP 2,5 s / 4 s; INP 200 / 500 ms;
 * CLS 0,1 / 0,25; FCP 1,8 / 3 s; TTFB 0,8 / 1,8 s.
 */
import { track } from '@/lib/analytics';

type Nota = 'bom' | 'melhorar' | 'ruim';

const LIMITES: Record<'lcp' | 'inp' | 'cls' | 'fcp' | 'ttfb', [number, number]> = {
  lcp: [2500, 4000],
  inp: [200, 500],
  cls: [0.1, 0.25],
  fcp: [1800, 3000],
  ttfb: [800, 1800],
};

function nota(nome: keyof typeof LIMITES, valor: number): Nota {
  const [bom, ruim] = LIMITES[nome];
  return valor <= bom ? 'bom' : valor <= ruim ? 'melhorar' : 'ruim';
}

function observar(tipo: string, fn: (e: PerformanceEntry) => void, extra?: Record<string, unknown>): void {
  try {
    new PerformanceObserver((lista) => lista.getEntries().forEach(fn)).observe({ type: tipo, buffered: true, ...extra });
  } catch {
    /* navegador sem esse tipo de medida */
  }
}

let iniciado = false;

export function iniciarVitais(): void {
  if (iniciado || typeof PerformanceObserver === 'undefined') return;
  iniciado = true;

  let lcp = 0;
  let fcp = 0;
  let inp = 0;
  // CLS: soma da pior janela de mudanças (até 5 s, com pausas de no máximo 1 s).
  let cls = 0;
  let janela = 0;
  let inicioJanela = 0;
  let ultimaMudanca = 0;

  observar('largest-contentful-paint', (e) => {
    lcp = e.startTime;
  });
  observar('paint', (e) => {
    if (e.name === 'first-contentful-paint') fcp = e.startTime;
  });
  observar('layout-shift', (e) => {
    const m = e as PerformanceEntry & { value: number; hadRecentInput: boolean };
    if (m.hadRecentInput) return;
    if (janela && m.startTime - ultimaMudanca < 1000 && m.startTime - inicioJanela < 5000) {
      janela += m.value;
    } else {
      janela = m.value;
      inicioJanela = m.startTime;
    }
    ultimaMudanca = m.startTime;
    cls = Math.max(cls, janela);
  });
  // INP: a interação mais lenta da visita (clique, toque ou tecla).
  observar(
    'event',
    (e) => {
      const ev = e as PerformanceEntry & { interactionId?: number };
      if (ev.interactionId) inp = Math.max(inp, ev.duration);
    },
    { durationThreshold: 40 },
  );

  let enviado = false;
  const enviar = () => {
    if (enviado || !lcp) return;
    enviado = true;
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const ttfb = nav ? Math.max(0, nav.responseStart - nav.startTime) : 0;
    const conexao = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection?.effectiveType;
    track('web_vitals', {
      rota: location.pathname,
      celular: window.matchMedia('(max-width: 767px)').matches,
      conexao: conexao ?? null,
      lcp: Math.round(lcp),
      lcp_nota: nota('lcp', lcp),
      fcp: Math.round(fcp),
      fcp_nota: nota('fcp', fcp),
      cls: Math.round(cls * 1000) / 1000,
      cls_nota: nota('cls', cls),
      inp: inp ? Math.round(inp) : null,
      inp_nota: inp ? nota('inp', inp) : null,
      ttfb: Math.round(ttfb),
      ttfb_nota: nota('ttfb', ttfb),
    });
  };
  // Na troca de aba ou ao fechar: é o último momento garantido para medir.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') enviar();
  });
  window.addEventListener('pagehide', enviar);
}
