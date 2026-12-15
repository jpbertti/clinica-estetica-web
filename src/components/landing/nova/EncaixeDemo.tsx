import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useMovimento } from '@/lib/movimento';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

/** Valor do horário de exemplo (Peeling químico na clínica demo). */
const VALOR = 220;

/** Onde cada fase começa na rolagem (0 a 1). A última faixa conta o valor. */
const MARCAS = [0.1, 0.2, 0.3, 0.42, 0.55, 0.66, 0.76];

function faseDoProgresso(p: number) {
  let f = 0;
  MARCAS.forEach((m, i) => {
    if (p >= m) f = i + 1;
  });
  return f;
}

/**
 * Cena principal da landing: a cliente que não confirmou sai da agenda (arrastando,
 * com Enter ou pelo botão), a primeira da lista de espera recebe o convite no
 * WhatsApp, aceita, e o horário é encaixado. Se a pessoa só rolar a página sem
 * mexer no cartão, a própria rolagem conduz a cena (e desfaz ao rolar de volta).
 * No computador a seção fica presa na tela; no celular a cena anda enquanto a agenda passa.
 */
export function EncaixeDemo() {
  const t = useT();
  const reduce = useRef(false);
  const timers = useRef<number[]>([]);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const mexeu = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const resetRef = useRef<HTMLButtonElement>(null);
  const autoRef = useRef<HTMLButtonElement>(null);
  const palcoRef = useRef<HTMLDivElement>(null);

  // GSAP chega depois do primeiro desenho (auditoria 12/12, 10.26).
  const mov = useMovimento();
  const [fase, setFase] = useState(0); // 0 parado · 1 saiu · 2 livre · 3 convite · 4 digitando · 5 resposta · 6 encaixe · 7 resultado
  const [offset, setOffset] = useState<{ dx: number; dy: number } | null>(null);
  const [quente, setQuente] = useState(false);
  const [valor, setValor] = useState(0);

  useEffect(() => {
    reduce.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lista = timers.current;
    return () => lista.forEach((id) => window.clearTimeout(id));
  }, []);

  const depois = (ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, reduce.current ? 0 : ms));
  };

  const contar = useCallback(() => {
    if (reduce.current) {
      setValor(VALOR);
      return;
    }
    const t0 = performance.now();
    const passo = (agora: number) => {
      const k = Math.min(1, (agora - t0) / 700);
      setValor(Math.round(VALOR * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  }, []);

  const liberar = useCallback(() => {
    if (fase !== 0) return;
    mexeu.current = true;
    setOffset(null);
    setQuente(false);
    setFase(1);
    depois(250, () => setFase(2));
    depois(700, () => setFase(3));
    depois(1500, () => setFase(4));
    depois(2600, () => setFase(5));
    depois(3200, () => setFase(6));
    depois(3700, () => {
      setFase(7);
      contar();
    });
  }, [fase, contar]);

  const recomecar = () => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
    setFase(0);
    setValor(0);
    requestAnimationFrame(() => autoRef.current?.focus({ preventScroll: true }));
  };

  useEffect(() => {
    if (fase === 7 && mexeu.current) resetRef.current?.focus({ preventScroll: true });
  }, [fase]);

  // Quem só rola a página também vê a cena: o progresso da rolagem escolhe a fase.
  // Depois que a pessoa arrasta ou toca no botão, a cena passa a ser dela e a rolagem para de mandar.
  useEffect(() => {
    const palco = palcoRef.current;
    if (!mov || !palco) return;
    const { gsap, ScrollTrigger } = mov;
    const aplicar = (p: number) => {
      if (mexeu.current) return;
      setFase(faseDoProgresso(p));
      const ini = MARCAS[MARCAS.length - 1];
      setValor(p <= ini ? 0 : Math.round(VALOR * Math.min(1, (p - ini) / 0.12)));
    };
    const mm = gsap.matchMedia();
    mm.add('(min-width: 1024px)', () => {
      const secao = palco.closest('section') ?? palco;
      ScrollTrigger.create({
        trigger: secao,
        start: 'top top',
        end: 'bottom bottom',
        onUpdate: (st) => aplicar(st.progress),
      });
    });
    mm.add('(max-width: 1023px)', () => {
      ScrollTrigger.create({
        trigger: palco,
        start: 'top 70%',
        end: 'bottom 95%',
        onUpdate: (st) => aplicar(st.progress),
      });
    });
    return () => mm.revert();
  }, [mov]);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (fase !== 0) return;
    mexeu.current = true;
    drag.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    setOffset({ dx: 0, dy: 0 });
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    setOffset({ dx, dy });
    setQuente(Math.hypot(dx, dy) > 110);
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const dist = Math.hypot(e.clientX - drag.current.x, e.clientY - drag.current.y);
    drag.current = null;
    setQuente(false);
    if (dist > 110) liberar();
    else setOffset(null);
  };

  const arrastando = offset !== null;

  return (
    <div className="lpn-demo grid items-center gap-10 lg:grid-cols-[5fr_6fr] lg:gap-16">
      <div>
        <p className="lpn-kicker lpn-kicker-dark">{t('landingNova.virada.eyebrow')}</p>
        <h2 className="mt-2 font-display text-[clamp(2.1rem,4.6vw,3.4rem)] font-bold leading-[1.05] text-white [text-wrap:balance]">{t('landingNova.virada.title')}</h2>
        <p className="mt-4 max-w-[36ch] text-lg leading-relaxed text-white/75">{t('landingNova.virada.lede')}</p>
        <ol className="mt-8 grid max-w-[40ch] gap-3">
          {(['s1', 's2', 's3'] as const).map((k, i) => (
            <li key={k} className="grid grid-cols-[28px_1fr] items-start gap-3 text-white/90">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-white/10 text-xs font-bold text-accent-bright">{i + 1}</span>
              <span>{t(`landingNova.virada.${k}`)}</span>
            </li>
          ))}
        </ol>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          {fase === 0 && (
            <button ref={autoRef} type="button" onClick={liberar} className="lpn-btn-gold">
              {t('landingNova.virada.play')}
            </button>
          )}
          {fase === 7 && mexeu.current && (
            <button
              ref={resetRef}
              type="button"
              onClick={recomecar}
              className="rounded-lg px-2 py-3 font-semibold text-accent-bright underline decoration-1 underline-offset-4"
            >
              {t('landingNova.virada.reset')}
            </button>
          )}
        </div>
        <p className="mt-4 text-sm text-white/60">{t('landingNova.virada.note')}</p>
      </div>

      <div ref={palcoRef} className="relative min-w-0" aria-label={t('landingNova.virada.stage')} role="group">
        <div className="lpn-agenda">
          <div className={cn('lpn-zone', quente && 'hot')} />
          <header className="mb-3 flex items-baseline justify-between gap-3">
            <h3 className="font-display text-xl font-bold text-primary">{t('landingNova.virada.day')}</h3>
            <span className="text-sm text-ink-muted">{t('landingNova.virada.who')}</span>
          </header>
          <div className="grid">
            <Linha hora="09:00" nome="Juliana Prado" servico={t('landingNova.virada.svcLimpeza')} />
            <Linha hora="10:30" nome="Beatriz Lopes" servico={t('landingNova.virada.svcSobrancelha')} />
            <div className="lpn-row">
              <time>14:00</time>
              <div className="lpn-slot">
                <div className={cn('lpn-free', fase === 2 || (fase >= 3 && fase < 6) ? 'on' : '')}>{t('landingNova.virada.free')}</div>
                <div className={cn('lpn-appt lpn-fill', fase >= 6 && 'on')} aria-live="polite">
                  <span className="lpn-tag">{t('landingNova.virada.tag')}</span>
                  <span className="n">Carla Mendes</span>
                  <span className="s">{t('landingNova.virada.svcPeeling')} · R$ 220</span>
                </div>
                <div
                  ref={cardRef}
                  role="button"
                  tabIndex={fase === 0 ? 0 : -1}
                  aria-hidden={fase !== 0}
                  aria-label={t('landingNova.virada.cardAria')}
                  onPointerDown={onDown}
                  onPointerMove={onMove}
                  onPointerUp={onUp}
                  onPointerCancel={onUp}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Delete') {
                      e.preventDefault();
                      liberar();
                    }
                  }}
                  className={cn('lpn-appt lpn-risk', arrastando && 'dragging', fase >= 1 && 'gone')}
                  style={
                    offset
                      ? {
                          transform: `translate(${offset.dx}px, ${offset.dy}px) rotate(${offset.dx / 40}deg)`,
                        }
                      : undefined
                  }
                >
                  <span className="lpn-badge">{t('landingNova.virada.badge')}</span>
                  <span className="n">Mariana Souza</span>
                  <span className="s">{t('landingNova.virada.svcPeeling')} · R$ 220</span>
                </div>
              </div>
            </div>
            <Linha hora="16:00" nome="Larissa Rocha" servico={t('landingNova.virada.svcMicro')} />
          </div>
        </div>

        <div className={cn('lpn-wa', fase >= 3 && 'on')} aria-live="polite">
          <div className="top">
            <span className="av">C</span>
            <span>
              <b>Carla Mendes</b>
              <span>{t('landingNova.virada.waSub')}</span>
            </span>
          </div>
          <div className="chat">
            <div className={cn('msg', fase >= 3 && 'on')}>
              {t('landingNova.virada.waMsg')}
              <small>13:12</small>
            </div>
            {fase === 4 && (
              <div className="typing" aria-hidden>
                <i />
                <i />
                <i />
              </div>
            )}
            <div className={cn('msg me', fase >= 5 && 'on')}>
              {t('landingNova.virada.waReply')}
              <small>13:13</small>
            </div>
          </div>
        </div>

        <div className={cn('lpn-result', fase >= 7 && 'on')}>
          <span className="text-xl text-accent-bright" aria-hidden>
            ✦
          </span>
          <div>
            <div className="num text-2xl font-bold text-ink">R$ {valor}</div>
            <div className="text-sm text-ink-muted">{t('landingNova.virada.result')}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Linha({ hora, nome, servico }: { hora: string; nome: string; servico: string }) {
  return (
    <div className="lpn-row">
      <time>{hora}</time>
      <div className="lpn-slot">
        <div className="lpn-appt">
          <span className="n">{nome}</span>
          <span className="s">{servico}</span>
        </div>
      </div>
    </div>
  );
}
