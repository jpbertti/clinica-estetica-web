import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CHART_PALETTE, COLOR_DIVIDER, COLOR_INK_MUTED, COLOR_PRIMARY } from '@/theme/tokens';
import { useI18n } from '@/i18n';

/**
 * Gráficos leves em SVG (antes era o recharts, uma biblioteca inteira nas telas de relatório).
 * Só o que os relatórios usam: barras verticais e rosca. Dica ao passar o mouse
 * ou tocar; no toque, a dica fica até tocar fora.
 */

// ====== Medida do contêiner =======================================
function useLargura<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [largura, setLargura] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setLargura(el.clientWidth);
    const ro = new ResizeObserver(() => setLargura(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, largura] as const;
}

/** Índice ativo da dica; no toque, some ao tocar fora do gráfico. */
function useDica(ref: React.RefObject<HTMLElement>) {
  const [ativo, setAtivo] = useState<number | null>(null);
  useEffect(() => {
    if (ativo === null) return;
    const fora = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAtivo(null);
    };
    document.addEventListener('pointerdown', fora);
    return () => document.removeEventListener('pointerdown', fora);
  }, [ativo, ref]);
  return [ativo, setAtivo] as const;
}

function Dica({ x, y, titulo, linha }: { x: number; y: number; titulo: string; linha: string }) {
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-bg-card px-3 py-2 text-sm shadow-card ring-1 ring-divider"
      style={{ left: x, top: y }}
    >
      <p className="font-semibold text-primary">{titulo}</p>
      <p className="num text-ink">{linha}</p>
    </div>
  );
}

// ====== Escala do eixo Y =========================================
/** Passos "redondos" (1, 2, 2,5, 5 × 10ⁿ) com cerca de 4 divisões. */
function escala(max: number, inteiros: boolean) {
  if (max <= 0) return { topo: inteiros ? 4 : 1, marcas: inteiros ? [0, 1, 2, 3, 4] : [0, 0.25, 0.5, 0.75, 1] };
  const bruto = max / 4;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const n = bruto / mag;
  let passo = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  if (inteiros) passo = Math.max(1, Math.ceil(passo));
  const topo = Math.ceil(max / passo - 1e-9) * passo;
  const marcas: number[] = [];
  for (let v = 0; v <= topo + passo / 2; v += passo) marcas.push(Number(v.toFixed(6)));
  return { topo, marcas };
}

const FONTE = 11;

// ====== Barras ===================================================
export interface Barra {
  rotulo: string;
  valor: number;
  /** Cor desta barra (padrão: verde da marca). */
  cor?: string;
}

interface BarrasProps {
  dados: Barra[];
  /** Nome da série na dica ("Agendamentos"). Sem ele, a dica mostra só o valor. */
  nome?: string;
  /** Formata o valor da dica (ex.: moeda). O eixo usa número compacto. */
  formatar?: (v: number) => string;
  /** Eixo só com números inteiros (contagens). */
  inteiros?: boolean;
  /** Texto curto no eixo X (a dica mostra o rótulo completo). */
  rotuloEixo?: (r: string) => string;
  altura?: number;
  cor?: string;
  /** Rótulo acessível do gráfico. */
  titulo?: string;
}

export function GraficoBarras({
  dados,
  nome,
  formatar,
  inteiros = false,
  rotuloEixo = (r) => r,
  altura = 240,
  cor = COLOR_PRIMARY,
  titulo,
}: BarrasProps) {
  const [ref, largura] = useLargura<HTMLDivElement>();
  const [ativo, setAtivo] = useDica(ref);
  const lang = useI18n((s) => s.lang);
  const compacto = useMemo(() => new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 1 }), [lang]);
  const fmt = formatar ?? ((v: number) => v.toLocaleString(lang));

  const { topo, marcas } = escala(Math.max(0, ...dados.map((d) => d.valor)), inteiros);
  const textos = marcas.map((m) => compacto.format(m));
  // Largura do eixo Y pelo maior rótulo (~6,5 px por caractere a 11 px).
  const eixoY = Math.max(...textos.map((t) => t.length)) * 6.5 + 10;
  const topoPx = 8;
  const baseX = 22; // espaço do eixo X
  const plotW = Math.max(0, largura - eixoY - 4);
  const plotH = altura - topoPx - baseX;
  const faixa = dados.length ? plotW / dados.length : 0;
  const barW = Math.min(36, faixa * 0.8);
  const y = (v: number) => topoPx + plotH - (v / topo) * plotH;
  // Pula rótulos do eixo X quando não cabem (~7 px por caractere + folga).
  const maiorRotulo = Math.max(1, ...dados.map((d) => rotuloEixo(d.rotulo).length));
  const pulo = faixa > 0 ? Math.max(1, Math.ceil((maiorRotulo * 7 + 8) / faixa)) : 1;

  const indicePorX = (clientX: number) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box || faixa === 0) return null;
    const i = Math.floor((clientX - box.left - eixoY) / faixa);
    return i >= 0 && i < dados.length ? i : null;
  };

  const d = ativo !== null ? dados[ativo] : null;

  return (
    <div ref={ref} className="relative w-full select-none" style={{ height: altura }}>
      {largura > 0 && (
        <svg
          width={largura}
          height={altura}
          role="img"
          aria-label={titulo}
          className="block touch-pan-y"
          onPointerMove={(e) => e.pointerType === 'mouse' && setAtivo(indicePorX(e.clientX))}
          onPointerDown={(e) => setAtivo(indicePorX(e.clientX))}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setAtivo(null)}
        >
          {/* Grade e eixo Y */}
          {marcas.map((m, i) => (
            <g key={m}>
              <line
                x1={eixoY}
                x2={eixoY + plotW}
                y1={y(m)}
                y2={y(m)}
                stroke={COLOR_DIVIDER}
                strokeDasharray={i === 0 ? undefined : '3 3'}
              />
              <text x={eixoY - 6} y={y(m)} dy="0.32em" textAnchor="end" fontSize={FONTE} fill={COLOR_INK_MUTED}>
                {textos[i]}
              </text>
            </g>
          ))}

          {/* Destaque da coluna sob o ponteiro */}
          {ativo !== null && (
            <rect x={eixoY + ativo * faixa} y={topoPx} width={faixa} height={plotH} fill={COLOR_DIVIDER} opacity={0.4} />
          )}

          {dados.map((b, i) => {
            const h = Math.max(0, topoPx + plotH - y(b.valor));
            const x = eixoY + i * faixa + (faixa - barW) / 2;
            const r = Math.min(6, barW / 2, h);
            const yb = topoPx + plotH - h;
            return (
              <g key={i}>
                {h > 0 && (
                  <path
                    d={`M${x},${yb + h}V${yb + r}Q${x},${yb} ${x + r},${yb}H${x + barW - r}Q${x + barW},${yb} ${x + barW},${yb + r}V${yb + h}Z`}
                    fill={b.cor ?? cor}
                  />
                )}
                {i % pulo === 0 && (
                  <text
                    x={eixoY + i * faixa + faixa / 2}
                    y={altura - 6}
                    textAnchor="middle"
                    fontSize={FONTE}
                    fill={COLOR_INK_MUTED}
                  >
                    {rotuloEixo(b.rotulo)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {d && ativo !== null && (
        <Dica
          x={Math.min(Math.max(eixoY + ativo * faixa + faixa / 2, 70), largura - 70)}
          y={Math.max(y(d.valor) - 6, 44)}
          titulo={d.rotulo}
          linha={nome ? `${nome}: ${fmt(d.valor)}` : fmt(d.valor)}
        />
      )}
    </div>
  );
}

// ====== Rosca ====================================================
export interface Fatia {
  nome: string;
  valor: number;
}

interface RoscaProps {
  dados: Fatia[];
  formatar?: (v: number) => string;
  altura?: number;
  titulo?: string;
}

const R_EXT = 80;
const R_INT = 50;
const FOLGA = (2 * Math.PI) / 180; // 2° entre as fatias

function ponto(r: number, a: number, c: number) {
  return `${c + r * Math.sin(a)},${c - r * Math.cos(a)}`;
}

/** Setor de anel de a0 a a1 (radianos, 0 = topo, sentido horário). */
function setor(a0: number, a1: number, c: number): string {
  // O arco SVG não fecha 360°: o anel inteiro vira duas metades.
  if (a1 - a0 >= 2 * Math.PI - 1e-6) return setor(a0, a0 + Math.PI, c) + setor(a0 + Math.PI, a1, c);
  const grande = a1 - a0 > Math.PI ? 1 : 0;
  return [
    `M${ponto(R_EXT, a0, c)}`,
    `A${R_EXT},${R_EXT} 0 ${grande} 1 ${ponto(R_EXT, a1, c)}`,
    `L${ponto(R_INT, a1, c)}`,
    `A${R_INT},${R_INT} 0 ${grande} 0 ${ponto(R_INT, a0, c)}`,
    'Z',
  ].join('');
}

export function GraficoRosca({ dados, formatar, altura = 200, titulo }: RoscaProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [ativo, setAtivo] = useDica(ref);
  const lang = useI18n((s) => s.lang);
  const fmt = formatar ?? ((v: number) => v.toLocaleString(lang));
  const lado = R_EXT * 2 + 4;
  const c = lado / 2;

  const positivos = dados.filter((d) => d.valor > 0);
  const total = positivos.reduce((acc, d) => acc + d.valor, 0);
  const folga = positivos.length > 1 ? FOLGA : 0;
  let a = 0;
  const fatias = positivos.map((d, i) => {
    const ang = (d.valor / total) * 2 * Math.PI;
    const f = { ...d, cor: CHART_PALETTE[i % CHART_PALETTE.length], a0: a + folga / 2, a1: a + ang - folga / 2 };
    a += ang;
    return f;
  });

  const f = ativo !== null ? fatias[ativo] : null;
  const meio = f ? (f.a0 + f.a1) / 2 : 0;

  return (
    <div ref={ref} className="relative flex w-full select-none items-center justify-center" style={{ height: altura }}>
      <svg
        viewBox={`0 0 ${lado} ${lado}`}
        width={lado}
        height={lado}
        role="img"
        aria-label={titulo}
        className="block"
        onPointerLeave={(e) => e.pointerType === 'mouse' && setAtivo(null)}
      >
        {fatias.map((s, i) => (
          <path
            key={i}
            d={setor(s.a0, s.a1, c)}
            fill={s.cor}
            opacity={ativo === null || ativo === i ? 1 : 0.55}
            className="transition-opacity duration-fast"
            onPointerEnter={(e) => e.pointerType === 'mouse' && setAtivo(i)}
            onPointerDown={() => setAtivo(i)}
          />
        ))}
      </svg>
      {f && (
        <DicaRosca altura={altura} lado={lado} meio={meio} titulo={f.nome} linha={fmt(f.valor)} refEl={ref} />
      )}
    </div>
  );
}

/** Dica da rosca: posicionada sobre a fatia, convertendo do viewBox para pixels. */
function DicaRosca({
  altura,
  lado,
  meio,
  titulo,
  linha,
  refEl,
}: {
  altura: number;
  lado: number;
  meio: number;
  titulo: string;
  linha: string;
  refEl: React.RefObject<HTMLDivElement>;
}) {
  const largura = refEl.current?.clientWidth ?? lado;
  // O SVG tem tamanho fixo (raios em px) e fica centrado no contêiner.
  const cx = largura / 2;
  const cy = altura / 2;
  const r = (R_EXT + R_INT) / 2;
  return (
    <Dica
      x={Math.min(Math.max(cx + r * Math.sin(meio), 70), largura - 70)}
      y={Math.max(cy - r * Math.cos(meio) - 8, 44)}
      titulo={titulo}
      linha={linha}
    />
  );
}
