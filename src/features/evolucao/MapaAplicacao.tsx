// Mapa de aplicação (item 11.3, PR D): a profissional toca no desenho para marcar
// onde aplicou, escolhe o produto e a quantidade de cada ponto, e vê a soma por
// produto. Os pontos são numerados na ordem em que foram marcados.
import { useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { FiltroChips } from '@/components/common/ItemCard';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import {
  CAIXA,
  LIMITE_PONTOS,
  UNIDADES,
  VISTAS,
  dose,
  moverPonto,
  novoPonto,
  quantidadeTexto,
  somaPorProduto,
  type PontoMapa,
  type ProdutoEvolucao,
  type Vista,
} from './evolucao';
import { Desenho } from './DesenhosMapa';

interface Props {
  mapa: PontoMapa[];
  /** Sem onChange, o mapa é só leitura. */
  onChange?: (mapa: PontoMapa[]) => void;
  produtos?: ProdutoEvolucao[];
}

export function MapaAplicacao({ mapa, onChange, produtos = [] }: Props) {
  const t = useT();
  const editavel = !!onChange;
  // Na leitura, só os desenhos com ponto.
  const vistas = editavel ? [...VISTAS] : VISTAS.filter((v) => mapa.some((m) => m.vista === v));
  const [vista, setVista] = useState<Vista>(() => mapa[0]?.vista ?? 'rosto');
  const [escolhido, setEscolhido] = useState<number | null>(null);
  const nomes = [...new Set(produtos.map((p) => p.produto.trim()).filter(Boolean))];
  const podeMarcar = editavel && nomes.length > 0 && mapa.length < LIMITE_PONTOS;
  const { largura, altura } = CAIXA[vista];
  const r = vista === 'rosto' ? 6 : 5;

  if (!editavel && mapa.length === 0) return null;

  const muda = (i: number, p: Partial<PontoMapa>) => onChange?.(mapa.map((m, j) => (j === i ? { ...m, ...p } : m)));
  const tira = (i: number) => {
    onChange?.(mapa.filter((_, j) => j !== i));
    setEscolhido(null);
  };

  const marcar = (e: MouseEvent<SVGSVGElement>) => {
    if (!podeMarcar || !onChange) return;
    const caixa = e.currentTarget.getBoundingClientRect();
    if (!caixa.width || !caixa.height) return;
    const x = ((e.clientX - caixa.left) / caixa.width) * 100;
    const y = ((e.clientY - caixa.top) / caixa.height) * 100;
    onChange([...mapa, novoPonto(vista, x, y, mapa, produtos)]);
    setEscolhido(mapa.length);
  };

  // Teclado: setas movem o ponto (com Shift, mais rápido); Delete tira.
  const teclas = (i: number) => (e: KeyboardEvent<SVGGElement>) => {
    if (!editavel) return;
    const passo = e.shiftKey ? 5 : 1;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-passo, 0],
      ArrowRight: [passo, 0],
      ArrowUp: [0, -passo],
      ArrowDown: [0, passo],
    };
    if (delta[e.key]) {
      e.preventDefault();
      onChange?.(mapa.map((m, j) => (j === i ? moverPonto(m, ...delta[e.key]) : m)));
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      tira(i);
    }
  };

  const daVista = mapa.map((m, i) => ({ m, n: i + 1, i })).filter((x) => x.m.vista === vista);
  const soma = somaPorProduto(mapa);
  const rotuloPonto = (n: number, m: PontoMapa) =>
    [t('evolucao.mapaPonto', { n }), m.produto, dose({ quantidade: m.quantidade, unidade: m.unidade })].filter(Boolean).join(' · ');

  return (
    <Card className="space-y-3">
      <h2 className="font-display text-lg text-primary">{t('evolucao.mapaTitulo')}</h2>
      {editavel && (
        <p className="text-sm text-ink-muted">{nomes.length ? t('evolucao.mapaAjuda') : t('evolucao.mapaSemProdutos')}</p>
      )}
      {vistas.length > 1 && (
        <FiltroChips
          opcoes={vistas.map((v) => {
            const n = mapa.filter((m) => m.vista === v).length;
            return { key: v, label: n ? `${t(`evolucao.vista.${v}`)} · ${n}` : t(`evolucao.vista.${v}`) };
          })}
          valor={vista}
          onChange={(v) => {
            setVista(v);
            setEscolhido(null);
          }}
        />
      )}

      <div className={cn('mx-auto w-full', vista === 'rosto' ? 'max-w-xs' : 'max-w-[14rem]')}>
        <svg
          viewBox={`0 0 ${largura} ${altura}`}
          className={cn('block w-full select-none', podeMarcar && 'cursor-crosshair')}
          role="group"
          aria-label={editavel ? t('evolucao.mapaDesenho', { vista: t(`evolucao.vista.${vista}`) }) : t(`evolucao.vista.${vista}`)}
          onClick={marcar}
        >
          <Desenho vista={vista} />
          {daVista.map(({ m, n, i }) => (
            <g
              key={i}
              role={editavel ? 'button' : 'img'}
              tabIndex={editavel ? 0 : undefined}
              aria-label={rotuloPonto(n, m)}
              aria-pressed={editavel ? escolhido === i : undefined}
              onClick={(e) => {
                e.stopPropagation();
                if (editavel) setEscolhido(i);
              }}
              onFocus={() => editavel && setEscolhido(i)}
              onKeyDown={teclas(i)}
              className={cn(editavel && 'cursor-pointer outline-none')}
            >
              <circle
                cx={(m.x / 100) * largura}
                cy={(m.y / 100) * altura}
                r={r}
                className={cn('fill-primary', escolhido === i ? 'stroke-accent [stroke-width:2.5]' : 'stroke-white [stroke-width:1.5]')}
              />
              <text
                x={(m.x / 100) * largura}
                y={(m.y / 100) * altura}
                dy="0.35em"
                textAnchor="middle"
                className="pointer-events-none fill-white font-semibold"
                fontSize={n > 9 ? 6 : 8}
              >
                {n}
              </text>
            </g>
          ))}
        </svg>
      </div>
      {editavel && <p className="text-center text-xs text-ink-muted">{t('evolucao.mapaTeclado')}</p>}

      {/* Pontos deste desenho */}
      {daVista.length === 0 ? (
        <p className="text-sm text-ink-muted">{t('evolucao.mapaVazio')}</p>
      ) : (
        <ol className="space-y-2">
          {daVista.map(({ m, n, i }) =>
            editavel ? (
              <li
                key={i}
                className={cn('space-y-2 rounded-xl border p-2', escolhido === i ? 'border-accent' : 'border-divider')}
              >
                <div className="flex items-end gap-2">
                  <span className="mb-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white">
                    {n}
                  </span>
                  <div className="min-w-0 flex-1">
                    <label className="label" htmlFor={`ponto-produto-${i}`}>{t('evolucao.produto')}</label>
                    <select
                      id={`ponto-produto-${i}`}
                      className="input-field"
                      value={m.produto}
                      onChange={(e) => {
                        const p = produtos.find((x) => x.produto.trim() === e.target.value);
                        muda(i, { produto: e.target.value, unidade: p?.unidade || m.unidade });
                      }}
                    >
                      {!nomes.includes(m.produto.trim()) && <option value={m.produto}>{m.produto || t('evolucao.mapaEscolha')}</option>}
                      {nomes.map((nome) => (
                        <option key={nome} value={nome}>{nome}</option>
                      ))}
                    </select>
                  </div>
                  <Button variant="text" aria-label={t('evolucao.mapaRemover', { n })} onClick={() => tira(i)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                {/* Quantidade e unidade lado a lado, alinhadas ao produto. */}
                <div className="grid grid-cols-2 gap-2 pl-10">
                  <Input
                    label={t('evolucao.quantidade')}
                    inputMode="decimal"
                    value={m.quantidade}
                    onChange={(e) => muda(i, { quantidade: e.target.value })}
                  />
                  <div>
                    <label className="label" htmlFor={`ponto-unidade-${i}`}>{t('evolucao.unidade')}</label>
                    <select
                      id={`ponto-unidade-${i}`}
                      className="input-field"
                      value={m.unidade}
                      onChange={(e) => muda(i, { unidade: e.target.value as PontoMapa['unidade'] })}
                    >
                      <option value="">{t('evolucao.semUnidade')}</option>
                      {UNIDADES.map((u) => (
                        <option key={u} value={u}>{t(`evolucao.un.${u}`)}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </li>
            ) : (
              <li key={i} className="flex items-center gap-2 text-sm text-ink">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white">
                  {n}
                </span>
                <span className="min-w-0 break-words">
                  {[m.produto, dose({ quantidade: m.quantidade, unidade: m.unidade })].filter(Boolean).join(' · ')}
                </span>
              </li>
            ),
          )}
        </ol>
      )}

      {soma.length > 0 && (
        <div className="border-t border-divider pt-3">
          <h3 className="text-xs font-semibold text-ink-muted">{t('evolucao.mapaSoma')}</h3>
          <ul className="mt-1 space-y-0.5 text-sm text-ink">
            {soma.map((g) => (
              <li key={`${g.produto}|${g.unidade}`} className="break-words">
                <span className="font-semibold">{g.produto}</span>
                {g.total !== null && ` · ${[quantidadeTexto(g.total), g.unidade].filter(Boolean).join(' ')}`}
                {` · ${g.pontos === 1 ? t('evolucao.mapaPontosUm') : t('evolucao.mapaPontos', { n: g.pontos })}`}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
