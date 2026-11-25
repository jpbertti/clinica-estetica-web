import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type CSSProperties } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useT } from '@/i18n';
import { cn } from '@/lib/cn';
import { guiaKey } from '@/lib/guia';

type Passo = {
  id: string;
  /** Valores de `data-guia` a procurar, na ordem; o primeiro visível vira o alvo. Vazio: cartão no centro. */
  alvos: string[];
};

// No celular, Serviços, Profissionais e Configurações ficam dentro do "Mais".
const PASSOS_CELULAR: Passo[] = [
  { id: 'painel', alvos: ['/admin'] },
  { id: 'agenda', alvos: ['/admin/agendamentos'] },
  { id: 'clientes', alvos: ['/admin/clientes'] },
  { id: 'caixa', alvos: ['/admin/caixa'] },
  { id: 'mais', alvos: ['mais'] },
  { id: 'fim', alvos: [] },
];

const PASSOS_COMPUTADOR: Passo[] = [
  { id: 'painel', alvos: ['/admin'] },
  { id: 'agenda', alvos: ['/admin/agendamentos'] },
  { id: 'clientes', alvos: ['/admin/clientes'] },
  { id: 'caixa', alvos: ['/admin/caixa'] },
  { id: 'servicos', alvos: ['/admin/servicos'] },
  { id: 'profissionais', alvos: ['/admin/profissionais'] },
  { id: 'configuracoes', alvos: ['/admin/configuracoes'] },
  { id: 'fim', alvos: [] },
];

function acharAlvo(alvos: string[]): HTMLElement | null {
  for (const a of alvos) {
    const els = document.querySelectorAll<HTMLElement>(`[data-guia="${a}"]`);
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
}

/**
 * Guia do painel (primeiro acesso da dona da clínica). Escurece a tela, destaca um
 * item do menu por vez e explica para que serve. Dá para pular a qualquer momento.
 */
export function GuiaPainel({ userId, onFim }: { userId: string; onFim: () => void }) {
  const t = useT();
  const celular = useMemo(() => window.matchMedia('(max-width: 767px)').matches, []);
  const passos = celular ? PASSOS_CELULAR : PASSOS_COMPUTADOR;
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const passo = passos[i];
  const ultimo = i === passos.length - 1;

  const medir = useCallback(() => {
    const el = acharAlvo(passo.alvos);
    setRect(el ? el.getBoundingClientRect() : null);
  }, [passo]);

  useLayoutEffect(() => {
    medir();
  }, [medir]);

  useEffect(() => {
    window.addEventListener('resize', medir);
    window.addEventListener('scroll', medir, true);
    return () => {
      window.removeEventListener('resize', medir);
      window.removeEventListener('scroll', medir, true);
    };
  }, [medir]);

  const encerrar = useCallback(
    (como: 'feito' | 'pulado') => {
      try {
        window.localStorage.setItem(guiaKey(userId), como);
      } catch {
        /* sem armazenamento: só não lembra */
      }
      onFim();
    },
    [userId, onFim],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') encerrar('pulado');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [encerrar]);

  // Onde o cartão fica: acima da barra de baixo, ao lado do menu lateral ou no centro.
  const M = 16;
  const W = Math.min(340, window.innerWidth - M * 2);
  let pos: CSSProperties;
  if (!rect) {
    pos = { left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: W };
  } else if (!celular && rect.right < 300) {
    pos = {
      left: rect.right + M,
      top: Math.max(M, Math.min(rect.top - 24, window.innerHeight - 260)),
      width: W,
    };
  } else if (rect.top > window.innerHeight / 2) {
    pos = { left: M, right: M, bottom: window.innerHeight - rect.top + M, marginInline: 'auto', maxWidth: W };
  } else {
    pos = { left: M, right: M, top: rect.bottom + M, marginInline: 'auto', maxWidth: W };
  }

  const P = 6;
  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-labelledby="guia-titulo">
      {rect ? (
        <div
          aria-hidden
          className="guia-foco pointer-events-none fixed rounded-xl transition-[left,top,width,height] duration-base"
          style={{ left: rect.left - P, top: rect.top - P, width: rect.width + P * 2, height: rect.height + P * 2 }}
        />
      ) : (
        <div aria-hidden className="guia-fundo fixed inset-0" />
      )}

      <div key={passo.id} className="anim-swap fixed rounded-2xl bg-bg-card p-5 shadow-elev" style={pos}>
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-semibold text-ink-muted">
            {t('guia.contador', { n: i + 1, total: passos.length })}
          </p>
          <button
            type="button"
            onClick={() => encerrar('pulado')}
            className="icon-btn -mr-2 -mt-2 h-9 w-9"
            aria-label={t('common.fechar')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <h2 id="guia-titulo" className="font-display text-lg font-bold text-primary">
          {t(`guia.${passo.id}.titulo`)}
        </h2>
        <p className="mt-1 text-sm text-ink-muted">{t(`guia.${passo.id}.texto`)}</p>

        <div className="mt-4 flex items-center justify-between gap-3">
          {ultimo ? (
            <span />
          ) : (
            <Button variant="cancel" size="sm" onClick={() => encerrar('pulado')}>
              {t('guia.pular')}
            </Button>
          )}
          <div className="flex items-center gap-2">
            {i > 0 && !ultimo && (
              <Button variant="text" size="sm" onClick={() => setI(i - 1)}>
                {t('guia.voltar')}
              </Button>
            )}
            <Button size="sm" onClick={() => (ultimo ? encerrar('feito') : setI(i + 1))}>
              {ultimo ? t('guia.concluir') : t('guia.proximo')}
            </Button>
          </div>
        </div>

        {/* Traços de progresso, como no FlowSteps */}
        <div className="mt-4 flex gap-1" aria-hidden>
          {passos.map((p, k) => (
            <span key={p.id} className={cn('h-1 flex-1 rounded-full', k <= i ? 'bg-primary' : 'bg-divider')} />
          ))}
        </div>
      </div>
    </div>
  );
}
