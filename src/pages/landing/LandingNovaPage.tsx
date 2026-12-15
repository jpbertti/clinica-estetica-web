import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, ChevronDown, Menu, X } from 'lucide-react';
import type { PlanoModel } from '@/types/models';
import { moeda } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useI18n, useT } from '@/i18n';
import { useSmoothScroll } from '@/lib/useSmoothScroll';
import { depoisDoDesenho, useMovimento } from '@/lib/movimento';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { EncaixeDemo } from '@/components/landing/nova/EncaixeDemo';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { ImagemDecorativa } from '@/components/ui/ImagemDecorativa';
import './landingNova.css';

const IMG = '/landing/v2';
/** Mesmo número de contato da landing atual (ainda provisório lá também). */
const LEMBRE_WHATSAPP = '5511999999999';

/**
 * Os planos vêm do banco, mas ficam lá embaixo: o cliente Supabase só baixa
 * quando a seção chega perto da tela (auditoria 12/12, 10.26).
 */
const repoPlanos = () => import('@/repositories/subscriptions').then((m) => m.subscriptionsRepo);

/** true quando o elemento chega a uma tela e meia de distância (e fica true). */
function usePerto(ref: RefObject<HTMLElement | null>) {
  const [perto, setPerto] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (perto || !el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setPerto(true);
      return;
    }
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setPerto(true), { rootMargin: '150% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, perto]);
  return perto;
}

/** Movimento reduzido: sem pin, sem parallax e sem vídeo em loop. */
function useReduzido() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)');
    setR(m.matches);
    const on = () => setR(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return r;
}

export default function LandingNovaPage() {
  // GSAP e Lenis chegam depois do primeiro desenho (auditoria 12/12, 10.26).
  const mov = useMovimento();
  useSmoothScroll(mov);
  // O primeiro desenho leva só o cabeçalho e a capa. As outras seções entram no
  // quadro seguinte: montar a página inteira no primeiro quadro custava segundos
  // de layout num celular lento e atrasava o título (auditoria 12/12, 10.26).
  // Com âncora no endereço (#planos), monta tudo de uma vez para a rolagem achar o alvo.
  const [resto, setResto] = useState(() => typeof window !== 'undefined' && window.location.hash.length > 1);
  useEffect(() => (resto ? undefined : depoisDoDesenho(() => setResto(true))), [resto]);
  const t = useT();
  const lang = useI18n((s) => s.lang);

  useEffect(() => {
    document.title = t('landingNova.docTitle');
  }, [t, lang]);

  // Fontes e imagens mudam as alturas: recalcula pin e parallax quando tudo carrega e ao trocar idioma.
  useEffect(() => {
    if (!mov) return;
    const refresh = () => mov.ScrollTrigger.refresh();
    if (document.readyState === 'complete') refresh();
    else window.addEventListener('load', refresh);
    return () => window.removeEventListener('load', refresh);
  }, [mov, resto]);
  useEffect(() => {
    if (!mov) return;
    const id = requestAnimationFrame(() => mov.ScrollTrigger.refresh());
    return () => cancelAnimationFrame(id);
  }, [lang, mov]);

  return (
    <div className="lpn min-h-dvh overflow-x-clip text-ink">
      <Cabecalho />
      <main>
        <Capa />
        {resto && (
          <>
            <Manha />
            {/* Cena principal: fica presa na tela por mais tempo (o maior trecho de rolagem da página); a rolagem conduz a cena. */}
            <section id="como-funciona" className="relative bg-[#1f3f30] py-24 md:py-32 lg:min-h-[280dvh] lg:py-0">
              <div className="lg:sticky lg:top-0 lg:flex lg:min-h-dvh lg:items-center lg:pt-16">
                <div className="mx-auto w-full max-w-6xl px-4 md:px-6">
                  <EncaixeDemo />
                </div>
              </div>
            </section>
            <PorDentro />
            <DoisLados />
            <NoBolso />
            <Planos />
            <Duvidas />
            <Fecho />
          </>
        )}
      </main>
      {resto && <Rodape />}
      <WhatsFlutuante />
    </div>
  );
}

/** Botão fixo do WhatsApp no canto inferior direito, com um anel pulsando em volta. */
function WhatsFlutuante() {
  const t = useT();
  return (
    <a
      href={`https://wa.me/${LEMBRE_WHATSAPP}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t('landing.wa.aria')}
      title={t('landing.wa.aria')}
      className="lpn-wa-fab fixed z-40 grid h-14 w-14 place-items-center rounded-full bg-[#25D366] text-white shadow-elev transition-transform duration-150 hover:scale-105 active:scale-95"
    >
      <WhatsAppIcon className="relative h-8 w-8" />
    </a>
  );
}

/* ============================ Cabeçalho ============================ */

function Cabecalho() {
  const t = useT();
  const [rolou, setRolou] = useState(false);
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    const on = () => setRolou(window.scrollY > 24);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const links = [
    { href: '#como-funciona', label: t('landingNova.nav.how') },
    { href: '#por-dentro', label: t('landingNova.nav.features') },
    { href: '#planos', label: t('landingNova.nav.plans') },
    { href: '#duvidas', label: t('landingNova.nav.faq') },
  ];
  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 transition-colors duration-300',
        rolou || aberto ? 'border-b border-divider bg-[#f6f4ef]/95 backdrop-blur' : 'bg-transparent',
      )}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 md:px-6">
        <Link to="/" aria-label="Lembrê" className="shrink-0">
          <img loading="eager" src="/lembre_escrito_360.webp" alt="Lembrê" width={720} height={241} className="h-7 w-auto" />
        </Link>
        <nav aria-label={t('landingNova.nav.label')} className="ml-6 hidden items-center gap-6 text-sm font-medium text-primary lg:flex">
          {links.map((l) => (
            <a key={l.href} href={l.href} className="transition-colors hover:text-accent">
              {l.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 md:gap-3">
          <Link to="/clinicas" className="hidden text-sm font-medium text-primary hover:text-accent xl:inline">
            {t('landingNova.nav.client')}
          </Link>
          <div className="hidden sm:block">
            <LanguageSwitcher />
          </div>
          <Link to="/login" className="hidden px-2 text-sm font-semibold text-primary hover:text-accent md:inline">
            {t('landingNova.nav.login')}
          </Link>
          <Link to="/cadastro-clinica" className="lpn-btn !min-h-[40px] !px-4 text-sm">
            {t('landingNova.nav.cta')}
          </Link>
          <button
            type="button"
            className="icon-btn lg:hidden"
            aria-label={aberto ? t('landingNova.nav.close') : t('landingNova.nav.open')}
            aria-expanded={aberto}
            onClick={() => setAberto((v) => !v)}
          >
            {aberto ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {aberto && (
        <div className="border-t border-divider bg-[#f6f4ef] px-4 pb-6 pt-2 lg:hidden">
          <nav aria-label={t('landingNova.nav.label')} className="grid">
            {links.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setAberto(false)} className="border-b border-divider py-4 font-display text-xl text-primary">
                {l.label}
              </a>
            ))}
            <Link to="/clinicas" className="border-b border-divider py-4 font-display text-xl text-primary">
              {t('landingNova.nav.client')}
            </Link>
            <Link to="/login" className="border-b border-divider py-4 font-display text-xl text-primary">
              {t('landingNova.nav.login')}
            </Link>
          </nav>
          <div className="mt-4">
            <LanguageSwitcher />
          </div>
        </div>
      )}
    </header>
  );
}

/* ============================ 1. Capa em camadas ============================ */

function Capa() {
  const t = useT();
  const mov = useMovimento();
  const reduzido = useReduzido();
  const raiz = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (!mov || reduzido || !raiz.current) return;
    const { gsap } = mov;
    const ctx = gsap.context(() => {
      // Cada plano anda numa velocidade: fundo devagar, celular mais rápido, galho na frente mais rápido ainda.
      const st = {
        trigger: raiz.current,
        start: 'top top',
        end: 'bottom top',
        scrub: true,
      };
      gsap.to('[data-plano="fundo"]', {
        yPercent: 8,
        scale: 1.06,
        ease: 'none',
        scrollTrigger: st,
      });
      gsap.to('[data-plano="texto"]', {
        y: -60,
        opacity: 0.2,
        ease: 'none',
        scrollTrigger: st,
      });
      gsap.to('[data-plano="celular"]', {
        y: -140,
        ease: 'none',
        scrollTrigger: st,
      });
      gsap.to('[data-plano="galho"]', {
        y: -320,
        rotate: -6,
        ease: 'none',
        scrollTrigger: st,
      });
      // A entrada do texto e do celular é CSS (lpn-entra, no landingNova.css): não espera o GSAP.
    }, raiz);

    // Profundidade com o mouse (só computador): os planos se separam um pouco.
    const fino = window.matchMedia('(pointer: fine)').matches;
    const el = raiz.current;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      gsap.to('[data-mouse="fundo"]', {
        x: x * -10,
        y: y * -6,
        duration: 0.8,
        ease: 'power2.out',
      });
      gsap.to('[data-mouse="celular"]', {
        x: x * 16,
        y: y * 10,
        duration: 0.8,
        ease: 'power2.out',
      });
      gsap.to('[data-mouse="galho"]', {
        x: x * 34,
        y: y * 18,
        duration: 0.8,
        ease: 'power2.out',
      });
    };
    if (fino) el.addEventListener('pointermove', onMove);
    return () => {
      ctx.revert();
      if (fino) el.removeEventListener('pointermove', onMove);
    };
  }, [mov, reduzido]);

  return (
    <section ref={raiz} className="lpn-hero" aria-labelledby="capa-titulo">
      {/* Plano 1: a sala (foto feita por IA) */}
      <div className="lpn-plane lpn-plane-bg" data-plano="fundo">
        <div className="h-full w-full" data-mouse="fundo">
          <picture>
            <source media="(min-width: 1024px)" srcSet={`${IMG}/sala.webp`} />
            <img src={`${IMG}/sala_m.webp`} alt="" loading="eager" decoding="async" />
          </picture>
        </div>
      </div>
      <div className="lpn-hero-veil" aria-hidden />

      {/* Plano 2: o texto, entre a sala e o celular */}
      <div className="relative z-[2] mx-auto flex min-h-[max(640px,100svh)] max-w-6xl flex-col px-4 pb-[46svh] pt-28 md:px-6 lg:justify-center lg:pb-16 lg:pt-24">
        <div data-plano="texto" className="max-w-xl">
          <p data-entra className="lpn-kicker">
            {t('landingNova.hero.eyebrow')}
          </p>
          <h1
            id="capa-titulo"
            data-entra
            className="mt-4 font-display text-[clamp(2.5rem,6.4vw,4.6rem)] font-bold leading-[1.02] tracking-tight text-primary [text-wrap:balance]"
          >
            {t('landingNova.hero.title')}
          </h1>
          <p data-entra className="mt-5 max-w-[46ch] text-lg leading-relaxed text-ink/80">
            {t('landingNova.hero.lede')}
          </p>
          <div data-entra className="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-5">
            <Link to="/cadastro-clinica" className="lpn-btn">
              {t('landingNova.cta')} <ArrowRight className="h-4 w-4" />
            </Link>
            <span className="text-sm text-ink/70">{t('landingNova.ctaNote')}</span>
          </div>
          <Link data-entra to="/clinicas" className="link-action mt-6 inline-flex items-center gap-1.5 text-sm">
            {t('landingNova.hero.client')} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Plano 3: o app no celular */}
      <div
        data-plano="celular"
        className="lpn-plane inset-x-0 bottom-[-16svh] z-[3] flex justify-center lg:bottom-auto lg:left-auto lg:right-[14%] lg:top-[16svh] lg:block"
      >
        <div data-mouse="celular" className="w-[min(60vw,270px)] lg:w-[clamp(240px,21vw,310px)]">
          <Celular>
            <img loading="eager" src={`${IMG}/telas/agenda.webp`} alt={t('landingNova.hero.phoneAlt')} decoding="async" />
          </Celular>
        </div>
      </div>

      {/* Plano 4: galho de eucalipto em primeiro plano */}
      <div
        data-plano="galho"
        aria-hidden
        className="lpn-plane bottom-[-6svh] right-[-8vw] z-[4] w-[34vw] max-w-[220px] lg:bottom-[-10svh] lg:right-[3vw] lg:w-[13vw] lg:max-w-[260px]"
      >
        <div data-mouse="galho">
          <ImagemDecorativa src={`${IMG}/galho.webp`} className="lpn-leaf w-full rotate-[8deg]" />
        </div>
      </div>
    </section>
  );
}

function Celular({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('lpn-phone', className)}>
      <div className="lpn-phone-screen">{children}</div>
    </div>
  );
}

/** Vídeo curto de uma função, em loop e sem som. Com movimento reduzido mostra só a capa. */
function VideoFuncao({ nome, alt }: { nome: string; alt: string }) {
  const reduzido = useReduzido();
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v || reduzido || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) v.play().catch(() => undefined);
      else v.pause();
    });
    io.observe(v);
    return () => io.disconnect();
  }, [reduzido]);
  if (reduzido) return <img src={`${IMG}/videos/${nome}.webp`} alt={alt} loading="lazy" decoding="async" />;
  return (
    <video ref={ref} muted loop playsInline preload="none" poster={`${IMG}/videos/${nome}.webp`} aria-label={alt}>
      <source src={`${IMG}/videos/${nome}.mp4`} type="video/mp4" />
    </video>
  );
}

/** Texto com trechos entre ** ** em negrito verde escuro (as traduções marcam o que destacar). */
function Destaque({ texto }: { texto: string }) {
  return (
    <>
      {texto.split('**').map((parte, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="font-semibold text-primary">
            {parte}
          </strong>
        ) : (
          parte
        ),
      )}
    </>
  );
}

/* ============================ 2. A manhã ============================ */

function Manha() {
  const t = useT();
  const mov = useMovimento();
  const reduzido = useReduzido();
  const raiz = useRef<HTMLElement>(null);
  const msgs = [
    { k: 'm1', quem: 'Juliana', hora: '07:42' },
    { k: 'm2', quem: 'Renata', hora: '07:58' },
    { k: 'm3', quem: 'Beatriz', hora: '08:15' },
    { k: 'm4', quem: 'Larissa', hora: '08:31' },
  ];

  useLayoutEffect(() => {
    if (!mov || reduzido || !raiz.current) return;
    const { gsap } = mov;
    const ctx = gsap.context(() => {
      // As mensagens chegam uma a uma, no ritmo da rolagem.
      gsap.fromTo(
        '[data-msg]',
        { y: 30, opacity: 0, scale: 0.96 },
        {
          y: 0,
          opacity: 1,
          scale: 1,
          ease: 'power2.out',
          stagger: 0.5,
          scrollTrigger: {
            trigger: '[data-msgs]',
            start: 'top 92%',
            end: 'bottom 70%',
            scrub: 0.6,
          },
        },
      );
    }, raiz);
    return () => ctx.revert();
  }, [mov, reduzido]);

  return (
    <section ref={raiz} className="relative py-24 md:py-32" aria-labelledby="manha-titulo">
      <div className="mx-auto grid max-w-6xl gap-12 px-4 md:px-6 lg:grid-cols-2 lg:items-center lg:gap-20">
        <div>
          <p className="lpn-kicker">{t('landingNova.manha.eyebrow')}</p>
          <h2 id="manha-titulo" className="mt-3 font-display text-[clamp(2rem,4.2vw,3.2rem)] font-bold leading-[1.08] text-primary [text-wrap:balance]">
            {t('landingNova.manha.title')}
          </h2>
          <p className="mt-5 max-w-[44ch] text-lg leading-relaxed text-ink/75">
            <Destaque texto={t('landingNova.manha.body')} />
          </p>
        </div>
        <div data-msgs className="grid gap-4 rounded-[28px] bg-[#e7f0ea] p-5 md:p-7">
          {msgs.map((m, i) => (
            <div key={m.k} data-msg className={cn('lpn-bubble', i % 2 === 1 && 'justify-self-end')}>
              <span className="block text-xs font-semibold text-primary">{m.quem}</span>
              <span className="block text-base text-ink">{t(`landingNova.manha.${m.k}`)}</span>
              <small>{m.hora}</small>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ============================ 4. Por dentro (trilho lateral) ============================ */

type Painel = { k: string; tela?: string; video?: string };
const PAINEIS: Painel[] = [
  { k: 'agenda', tela: 'agenda' },
  { k: 'lembrete', video: 'lembrete' },
  { k: 'espera', tela: 'espera' },
  { k: 'ficha', tela: 'ficha' },
  { k: 'termo', video: 'termo' },
];
const EXTRAS = ['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8'];

function PorDentro() {
  const t = useT();
  const mov = useMovimento();
  const reduzido = useReduzido();
  const raiz = useRef<HTMLElement>(null);
  const trilho = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!mov || reduzido || !raiz.current || !trilho.current) return;
    const { gsap } = mov;
    const mm = gsap.matchMedia();
    mm.add('(min-width: 1024px)', () => {
      const el = trilho.current!;
      // O último cartão para com a mesma folga da margem esquerda (o padding final do flex não entra no scrollWidth).
      const distancia = () => {
        const ultimo = el.lastElementChild as HTMLElement | null;
        if (!ultimo) return 0;
        const folga = parseFloat(getComputedStyle(el).paddingLeft) || 24;
        return Math.max(0, ultimo.offsetLeft + ultimo.offsetWidth + folga - el.clientWidth);
      };
      gsap.to(el, {
        x: () => -distancia(),
        ease: 'none',
        scrollTrigger: {
          trigger: raiz.current,
          start: 'top top',
          end: () => `+=${distancia()}`,
          pin: true,
          scrub: 0.8,
          invalidateOnRefresh: true,
        },
      });
    });
    return () => mm.revert();
  }, [mov, reduzido]);

  return (
    <section
      ref={raiz}
      id="por-dentro"
      className="relative scroll-mt-16 overflow-hidden py-24 md:py-28 lg:flex lg:h-dvh lg:flex-col lg:justify-center lg:py-0"
      aria-labelledby="dentro-titulo"
    >
      <div className="mx-auto w-full max-w-6xl px-4 md:px-6">
        <p className="lpn-kicker">{t('landingNova.dentro.eyebrow')}</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <h2 id="dentro-titulo" className="font-display text-[clamp(2rem,4.2vw,3.2rem)] font-bold leading-[1.08] text-primary [text-wrap:balance]">
            {t('landingNova.dentro.title')}
          </h2>
          <p className="max-w-[34ch] text-sm text-ink/70">{t('landingNova.dentro.note')}</p>
        </div>
      </div>

      <div
        ref={trilho}
        className={cn(
          'lpn-rail mt-10 flex snap-x snap-mandatory gap-6 overflow-x-auto px-4 pb-4 md:px-6 lg:pl-[max(1.5rem,calc((100vw-72rem)/2+1.5rem))] lg:pr-[10vw]',
          // Com o trilho preso na rolagem, quem anda para o lado é o GSAP; com movimento reduzido, a rolagem é manual.
          !reduzido && 'lg:snap-none lg:overflow-visible',
        )}
      >
        {PAINEIS.map((p, i) => (
          <article key={p.k} className="flex w-[82vw] max-w-[540px] shrink-0 snap-center gap-6 rounded-[28px] bg-bg-card p-5 shadow-card sm:w-[520px] md:p-7">
            <div className="w-[42%] shrink-0">
              <Celular>
                {p.video ? (
                  <VideoFuncao nome={p.video} alt={t(`landingNova.dentro.${p.k}.alt`)} />
                ) : (
                  <img src={`${IMG}/telas/${p.tela}.webp`} alt={t(`landingNova.dentro.${p.k}.alt`)} loading="lazy" decoding="async" />
                )}
              </Celular>
            </div>
            <div className="flex min-w-0 flex-col justify-center">
              <span className="num text-sm font-semibold text-accent">{String(i + 1).padStart(2, '0')}</span>
              <h3 className="mt-2 font-display text-2xl font-bold leading-tight text-primary">{t(`landingNova.dentro.${p.k}.t`)}</h3>
              <p className="mt-3 text-base leading-relaxed text-ink/75">{t(`landingNova.dentro.${p.k}.d`)}</p>
            </div>
          </article>
        ))}
        <article className="flex w-[82vw] max-w-[420px] shrink-0 snap-center flex-col justify-center rounded-[28px] bg-[#1f3f30] p-7 text-white sm:w-[400px]">
          <h3 className="font-display text-2xl font-bold text-white">{t('landingNova.dentro.extrasTitle')}</h3>
          <ul className="mt-5 grid gap-3">
            {EXTRAS.map((e) => (
              <li key={e} className="flex items-start gap-3 text-base text-white/85">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent-bright" />
                {t(`landingNova.dentro.${e}`)}
              </li>
            ))}
          </ul>
        </article>
      </div>
    </section>
  );
}

/* ============================ 5. Dois lados ============================ */

function DoisLados() {
  const t = useT();
  const mov = useMovimento();
  const reduzido = useReduzido();
  const raiz = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (!mov || reduzido || !raiz.current) return;
    const { gsap } = mov;
    const ctx = gsap.context(() => {
      // Os dois lados se revelam de fora para dentro, cada um vindo do seu canto.
      gsap.fromTo(
        '[data-lado="cliente"]',
        { clipPath: 'inset(0 100% 0 0 round 28px)' },
        {
          clipPath: 'inset(0 0% 0 0 round 28px)',
          ease: 'power2.out',
          scrollTrigger: {
            trigger: raiz.current,
            start: 'top 75%',
            end: 'top 25%',
            scrub: 0.6,
          },
        },
      );
      gsap.fromTo(
        '[data-lado="clinica"]',
        { clipPath: 'inset(0 0 0 100% round 28px)' },
        {
          clipPath: 'inset(0 0 0 0% round 28px)',
          ease: 'power2.out',
          scrollTrigger: {
            trigger: raiz.current,
            start: 'top 60%',
            end: 'top 10%',
            scrub: 0.6,
          },
        },
      );
    }, raiz);
    return () => ctx.revert();
  }, [mov, reduzido]);

  return (
    <section ref={raiz} className="py-24 md:py-32" aria-labelledby="lados-titulo">
      <div className="mx-auto max-w-6xl px-4 md:px-6">
        <p className="lpn-kicker">{t('landingNova.lados.eyebrow')}</p>
        <h2 id="lados-titulo" className="mt-3 max-w-3xl font-display text-[clamp(2rem,4.2vw,3.2rem)] font-bold leading-[1.08] text-primary [text-wrap:balance]">
          {t('landingNova.lados.title')}
        </h2>
        <div className="mt-12 grid gap-6 md:grid-cols-2">
          <div data-lado="cliente" className="flex flex-col gap-6 rounded-[28px] bg-[#ece7dc] p-6 sm:flex-row md:p-8">
            <div className="mx-auto w-[56%] shrink-0 sm:mx-0 sm:w-[44%]">
              <Celular>
                <VideoFuncao nome="agendar" alt={t('landingNova.lados.clientAlt')} />
              </Celular>
            </div>
            <div className="flex flex-col justify-center">
              <p className="eyebrow-sm">{t('landingNova.lados.clientLabel')}</p>
              <p className="mt-2 font-display text-xl font-bold leading-snug text-primary">{t('landingNova.lados.clientTitle')}</p>
              <p className="mt-3 text-base leading-relaxed text-ink/75">{t('landingNova.lados.clientBody')}</p>
              <Link to="/clinicas" className="link-action mt-5 inline-flex items-center gap-1.5 text-sm">
                {t('landingNova.hero.client')} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
          <div data-lado="clinica" className="flex flex-col gap-6 rounded-[28px] bg-primary p-6 text-white sm:flex-row md:p-8">
            <div className="mx-auto w-[56%] shrink-0 sm:mx-0 sm:w-[44%]">
              <Celular>
                <img src={`${IMG}/telas/agenda.webp`} alt={t('landingNova.lados.clinicAlt')} loading="lazy" decoding="async" />
              </Celular>
            </div>
            <div className="flex flex-col justify-center">
              <p className="font-display text-sm font-medium italic text-accent-bright">{t('landingNova.lados.clinicLabel')}</p>
              <p className="mt-2 font-display text-xl font-bold leading-snug text-white">{t('landingNova.lados.clinicTitle')}</p>
              <p className="mt-3 text-base leading-relaxed text-white/80">{t('landingNova.lados.clinicBody')}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ============================ 6. Planos ============================ */

type Ciclo = 'mensal' | 'semestral' | 'anual';

function Planos() {
  const t = useT();
  const [ciclo, setCiclo] = useState<Ciclo>('anual');
  const secao = useRef<HTMLElement>(null);
  const perto = usePerto(secao);
  const { data: planos = [], isPending } = useQuery({
    queryKey: ['landing', 'planos'],
    queryFn: async () => (await repoPlanos()).listAtivos(),
    staleTime: 5 * 60 * 1000,
    enabled: perto,
  });
  const { data: precos = [] } = useQuery({
    queryKey: ['landing', 'precosCiclo'],
    queryFn: async () => (await repoPlanos()).listPrecosCiclo(),
    staleTime: 5 * 60 * 1000,
    enabled: perto,
  });
  const preco = (p: PlanoModel, c: Ciclo) => {
    const row = precos.find((x) => x.planoId === p.id && x.ciclo === c);
    return row ? { mensal: row.precoMensal, original: row.precoMensalOriginal } : { mensal: p.precoMensal, original: p.precoOriginal };
  };
  const ciclos: { key: Ciclo; label: string; badge?: string }[] = [
    { key: 'mensal', label: t('landing.plans.monthly') },
    { key: 'semestral', label: t('landing.plans.semestral') },
    {
      key: 'anual',
      label: t('landing.plans.annual'),
      badge: t('landing.plans.annualBadge'),
    },
  ];
  const destaque = planos.length > 2 ? Math.floor(planos.length / 2) : -1;

  return (
    <section ref={secao} className="border-t border-divider pt-24 pb-24 md:pt-32 md:pb-32" aria-labelledby="planos-titulo">
      <div className="mx-auto max-w-6xl px-4 md:px-6">
        <div>
          <p className="lpn-kicker">{t('landingNova.planos.eyebrow')}</p>
          <h2
            id="planos-titulo"
            className="mt-3 max-w-2xl font-display text-[clamp(2rem,4.2vw,3.2rem)] font-bold leading-[1.08] text-primary [text-wrap:balance]"
          >
            {t('landingNova.planos.title')}
          </h2>
          <p className="mt-4 max-w-[52ch] text-lg text-ink/75">{t('landingNova.planos.lede')}</p>
        </div>

        {/* O link "Planos" do menu cai aqui: direto no seletor de ciclo e nos valores. */}
        <div id="planos" className="mt-12 scroll-mt-24 flex flex-col items-center">
          <div
            role="radiogroup"
            aria-label={t('landingNova.planos.cycle')}
            className="grid w-full grid-cols-3 gap-1 rounded-full border border-divider bg-bg-card p-1 sm:inline-flex sm:w-auto"
          >
            {ciclos.map((c) => (
              <button
                key={c.key}
                type="button"
                role="radio"
                aria-checked={ciclo === c.key}
                onClick={() => setCiclo(c.key)}
                className={cn(
                  'inline-flex min-h-[44px] min-w-0 flex-col items-center justify-center rounded-full px-2 py-1 text-sm font-semibold leading-tight transition sm:shrink-0 sm:flex-row sm:gap-1.5 sm:px-4 sm:py-2',
                  ciclo === c.key ? 'bg-primary text-white' : 'text-primary hover:bg-primary/5',
                )}
              >
                {c.label}
                {c.badge && (
                  <span className={cn('text-xs font-bold', ciclo === c.key ? 'text-accent-bright' : 'text-accent')}>{c.badge}</span>
                )}
              </button>
            ))}
          </div>
        </div>

        {isPending ? (
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-96" />
            ))}
          </div>
        ) : planos.length === 0 ? (
          <p className="mt-8 text-ink/70">{t('landing.plans.empty')}</p>
        ) : (
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {planos.map((p, i) => {
              const v = preco(p, ciclo);
              const riscado = v.original != null && v.original > v.mensal;
              const forte = i === destaque;
              return (
                <article
                  key={p.id}
                  className={cn(
                    'relative flex flex-col rounded-[24px] border p-7',
                    forte ? 'border-transparent bg-[#1f3f30] text-white shadow-elev' : 'border-divider bg-bg-card',
                  )}
                >
                  {forte && <span className="absolute right-6 top-6 font-display text-sm italic text-accent-bright">{t('landing.plans.popular')}</span>}
                  <h3 className={cn('font-display text-2xl font-bold', forte ? 'text-white' : 'text-primary')}>{p.nome}</h3>
                  {p.descricao && <p className={cn('mt-1 text-sm', forte ? 'text-white/70' : 'text-ink/65')}>{p.descricao}</p>}
                  <div className="mt-6">
                    {riscado && <span className={cn('num text-sm line-through', forte ? 'text-white/50' : 'text-ink/45')}>{moeda(v.original!)}</span>}
                    <p>
                      <span className={cn('num font-display text-4xl font-bold', forte ? 'text-white' : 'text-ink')}>{moeda(v.mensal)}</span>
                      <span className={cn('ml-1 text-sm', forte ? 'text-white/70' : 'text-ink/60')}>{t('landing.plans.perMonth')}</span>
                    </p>
                    {ciclo !== 'mensal' && (
                      <p className={cn('mt-1 text-xs', forte ? 'text-white/60' : 'text-ink/55')}>
                        {ciclo === 'semestral' ? t('landing.plans.billedSemiannually') : t('landing.plans.billedAnnually')}{' '}
                        <span className="num">{moeda(v.mensal * (ciclo === 'semestral' ? 6 : 12))}</span>
                      </p>
                    )}
                  </div>
                  <ul className={cn('mt-6 flex-1 space-y-2.5 border-t pt-6', forte ? 'border-white/15' : 'border-divider')}>
                    {p.recursos.map((r, j) => (
                      <li key={j} className={cn('flex items-start gap-2.5 text-sm', forte ? 'text-white/90' : 'text-ink')}>
                        <Check className={cn('mt-0.5 h-4 w-4 shrink-0', forte ? 'text-accent-bright' : 'text-accent')} />
                        {r}
                      </li>
                    ))}
                  </ul>
                  <Link
                    to="/cadastro-clinica"
                    className={cn(
                      'mt-8 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition',
                      forte ? 'bg-accent text-[#1f2a24] hover:opacity-90' : 'border border-primary/25 text-primary hover:bg-primary/5',
                    )}
                  >
                    {t('landingNova.cta')} <ArrowRight className="h-4 w-4" />
                  </Link>
                </article>
              );
            })}
          </div>
        )}
        <p className="mt-6 text-sm text-ink/60">{t('landingNova.planos.foot')}</p>
      </div>
    </section>
  );
}

/* ============================ No celular (instalar como app) ============================ */

type Sistema = 'android' | 'ios';
/** Segundo do vídeo em que cada passo começa (ver gerar_pwa.py). */
const PASSOS_TEMPO: Record<Sistema, number[]> = {
  android: [0, 1.2, 3.3],
  ios: [0, 1.2, 2.8],
};

function NoBolso() {
  const t = useT();
  const reduzido = useReduzido();
  const [so, setSo] = useState<Sistema>('android');
  const [passo, setPasso] = useState(0);
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    setPasso(0);
    const v = ref.current;
    if (!v || reduzido || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) v.play().catch(() => undefined);
      else v.pause();
    });
    io.observe(v);
    return () => io.disconnect();
  }, [so, reduzido]);

  const aoTempo = () => {
    const v = ref.current;
    if (!v) return;
    const marcas = PASSOS_TEMPO[so];
    let i = 0;
    marcas.forEach((m, k) => {
      if (v.currentTime >= m) i = k;
    });
    setPasso(i);
  };

  const sistemas: { key: Sistema; label: string }[] = [
    { key: 'android', label: t('landing.pwa.android') },
    { key: 'ios', label: t('landing.pwa.ios') },
  ];

  return (
    <section id="no-celular" className="scroll-mt-16 border-t border-divider py-24 md:py-32" aria-labelledby="no-celular-titulo">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 md:px-6 lg:grid-cols-[6fr_5fr] lg:gap-20">
        <div>
          <p className="lpn-kicker">{t('landing.pwa.tag')}</p>
          <h2 id="no-celular-titulo" className="mt-3 font-display text-[clamp(2rem,4.2vw,3.2rem)] font-bold leading-[1.08] text-primary [text-wrap:balance]">
            {t('landing.pwa.title')}
          </h2>
          <p className="mt-4 max-w-[46ch] text-lg text-ink/75">{t('landing.pwa.subtitle')}</p>

          <div role="tablist" aria-label={t('landing.pwa.tag')} className="mt-8 inline-flex gap-1 rounded-full border border-divider bg-bg-card p-1">
            {sistemas.map((s) => (
              <button
                key={s.key}
                type="button"
                role="tab"
                aria-selected={so === s.key}
                aria-controls="no-celular-passos"
                onClick={() => setSo(s.key)}
                className={cn(
                  'min-h-[44px] rounded-full px-5 text-sm font-semibold transition',
                  so === s.key ? 'bg-primary text-white' : 'text-primary hover:bg-primary/5',
                )}
              >
                {s.label}
              </button>
            ))}
          </div>

          <ol id="no-celular-passos" role="tabpanel" className="mt-8 grid max-w-[46ch] gap-5">
            {(['s1', 's2', 's3'] as const).map((k, i) => {
              const ativo = !reduzido && passo === i;
              return (
                <li key={k} className="grid grid-cols-[36px_1fr] items-start gap-4">
                  <span
                    className={cn(
                      'grid h-9 w-9 place-items-center rounded-full font-display text-sm font-bold transition-colors duration-300',
                      ativo ? 'bg-primary text-white' : 'bg-primary/10 text-primary',
                    )}
                  >
                    {i + 1}
                  </span>
                  <span className={cn('pt-1.5 leading-relaxed transition-colors duration-300', ativo || reduzido ? 'text-ink' : 'text-ink/55')}>
                    {t(`landing.pwa.${so}.${k}`)}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="mt-8 text-sm text-ink/60">{t('landing.pwa.done')}</p>
        </div>

        <div className="mx-auto w-full max-w-[300px]">
          <Celular>
            {reduzido ? (
              <img src={`${IMG}/videos/instalar_${so}.webp`} alt={t('landing.pwa.title')} loading="lazy" decoding="async" />
            ) : (
              <video
                key={so}
                ref={ref}
                muted
                loop
                playsInline
                preload="none"
                poster={`${IMG}/videos/instalar_${so}.webp`}
                aria-label={t('landing.pwa.title')}
                onTimeUpdate={aoTempo}
              >
                <source src={`${IMG}/videos/instalar_${so}.mp4`} type="video/mp4" />
              </video>
            )}
          </Celular>
        </div>
      </div>
    </section>
  );
}

/* ============================ Dúvidas ============================ */

const PERGUNTAS = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'];

function Duvidas() {
  const t = useT();
  const [aberta, setAberta] = useState<string | null>('q1');
  return (
    <section id="duvidas" className="scroll-mt-16 pb-24 md:pb-32" aria-labelledby="duvidas-titulo">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 md:px-6 lg:grid-cols-[1fr_2fr] lg:gap-16">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p className="lpn-kicker">{t('landingNova.faq.eyebrow')}</p>
          <h2 id="duvidas-titulo" className="mt-3 font-display text-[clamp(2rem,4.2vw,3rem)] font-bold leading-[1.08] text-primary">
            {t('landingNova.faq.title')}
          </h2>
          <p className="mt-6 max-w-[32ch] text-ink/70">{t('landingNova.faq.waHint')}</p>
          <a
            href={`https://wa.me/${LEMBRE_WHATSAPP}?text=${encodeURIComponent(t('landingNova.faq.waMsg'))}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex min-h-[48px] items-center gap-2.5 rounded-full bg-accent px-5 text-sm font-semibold text-[#1f2a24] transition hover:brightness-95 active:scale-[0.98]"
          >
            <WhatsAppIcon className="h-5 w-5" />
            {t('landingNova.faq.wa')}
          </a>
        </div>
        <div className="border-t border-divider">
          {PERGUNTAS.map((q) => {
            const on = aberta === q;
            return (
              <div key={q} className="border-b border-divider">
                <h3>
                  <button
                    type="button"
                    aria-expanded={on}
                    aria-controls={`faq-${q}`}
                    onClick={() => setAberta(on ? null : q)}
                    className="flex w-full items-center justify-between gap-4 py-5 text-left font-display text-lg font-bold text-primary md:text-xl"
                  >
                    {t(`landingNova.faq.${q}.q`)}
                    <ChevronDown className={cn('h-5 w-5 shrink-0 text-accent transition-transform duration-300', on && 'rotate-180')} />
                  </button>
                </h3>
                <div id={`faq-${q}`} className={cn('grid transition-[grid-template-rows,opacity] duration-300', on ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
                  <div className="overflow-hidden">
                    <p className="max-w-[60ch] pb-6 text-base leading-relaxed text-ink/75">{t(`landingNova.faq.${q}.a`)}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ============================ 7. Fecho ============================ */

function Fecho() {
  const t = useT();
  const mov = useMovimento();
  const reduzido = useReduzido();
  const raiz = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!mov || reduzido || !raiz.current) return;
    const { gsap } = mov;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '[data-fecho-img]',
        { scale: 1.12 },
        {
          scale: 1,
          ease: 'none',
          scrollTrigger: {
            trigger: raiz.current,
            start: 'top bottom',
            end: 'bottom bottom',
            scrub: true,
          },
        },
      );
    }, raiz);
    return () => ctx.revert();
  }, [mov, reduzido]);
  return (
    <section ref={raiz} className="relative isolate overflow-hidden" aria-labelledby="fecho-titulo">
      <img
        data-fecho-img
        src={`${IMG}/recepcao.webp`}
        alt=""
        loading="lazy"
        decoding="async"
        className="absolute inset-0 -z-10 h-full w-full object-cover object-[70%_50%]"
      />
      <div className="lpn-close-veil absolute inset-0 -z-10" aria-hidden />
      <div className="mx-auto flex min-h-[78dvh] max-w-6xl flex-col justify-center px-4 py-24 md:px-6">
        <p className="lpn-kicker lpn-kicker-dark">{t('landingNova.fecho.eyebrow')}</p>
        <h2 id="fecho-titulo" className="mt-4 max-w-2xl font-display text-[clamp(2.2rem,5vw,3.8rem)] font-bold leading-[1.05] text-white [text-wrap:balance]">
          {t('landingNova.fecho.title')}
        </h2>
        <p className="mt-5 max-w-[44ch] text-lg text-white/80">{t('landingNova.fecho.body')}</p>
        <div className="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-5">
          <Link to="/cadastro-clinica" className="lpn-btn !bg-accent !text-[#1f2a24] hover:opacity-90">
            {t('landingNova.cta')} <ArrowRight className="h-4 w-4" />
          </Link>
          <span className="text-sm text-white/70">{t('landingNova.ctaNote')}</span>
        </div>
      </div>
    </section>
  );
}

/* ============================ Rodapé ============================ */

function Rodape() {
  const t = useT();
  return (
    <footer className="bg-[#16261d] text-white/75">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 md:grid-cols-[2fr_1fr_1fr] md:px-6">
        <div>
          <img loading="lazy" src="/lembre_escrito_360.webp" alt="Lembrê" width={720} height={241} className="h-7 w-auto brightness-0 invert" />
          <p className="mt-4 max-w-[36ch] text-sm">{t('landingNova.footer.about')}</p>
          <div className="mt-5">
            <LanguageSwitcher />
          </div>
        </div>
        <nav aria-label={t('landingNova.footer.product')} className="grid content-start gap-3 text-sm">
          <p className="font-display text-sm italic text-accent-bright">{t('landingNova.footer.product')}</p>
          <a href="#como-funciona" className="hover:text-white">
            {t('landingNova.nav.how')}
          </a>
          <a href="#por-dentro" className="hover:text-white">
            {t('landingNova.nav.features')}
          </a>
          <a href="#planos" className="hover:text-white">
            {t('landingNova.nav.plans')}
          </a>
          <Link to="/cadastro-clinica" className="hover:text-white">
            {t('landingNova.nav.cta')}
          </Link>
        </nav>
        <nav aria-label={t('landingNova.footer.access')} className="grid content-start gap-3 text-sm">
          <p className="font-display text-sm italic text-accent-bright">{t('landingNova.footer.access')}</p>
          <Link to="/clinicas" className="hover:text-white">
            {t('landingNova.nav.client')}
          </Link>
          <Link to="/login" className="hover:text-white">
            {t('landingNova.nav.login')}
          </Link>
          <Link to="/privacidade" className="hover:text-white">
            {t('legal.privacy')}
          </Link>
          <Link to="/termos" className="hover:text-white">
            {t('legal.terms')}
          </Link>
          <Link to="/termos-clinica" className="hover:text-white">
            {t('legal.clinicTerms')}
          </Link>
          <Link to="/status" className="hover:text-white">
            {t('status.title')}
          </Link>
        </nav>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-6xl px-4 py-5 text-xs text-white/50 md:px-6">{t('landingNova.footer.images')}</p>
      </div>
    </footer>
  );
}
