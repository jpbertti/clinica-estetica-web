import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  CalendarX2,
  Camera,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  CreditCard,
  Menu,
  Package,
  Smartphone,
  Sparkles,
  Star,
  TrendingUp,
  X,
  type LucideIcon,
} from 'lucide-react';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import type { PlanoModel } from '@/types/models';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useI18n, useT } from '@/i18n';
import { useSmoothScroll } from '@/lib/useSmoothScroll';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { HeroParticles } from '@/components/landing/HeroParticles';
import { CaixaRegistradoraIcon } from '@/components/icons/MarcaIcons';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';

/** Ícone dos blocos da landing: Lucide ou SVG próprio. */
type IconeLanding = ComponentType<{ className?: string }>;

gsap.registerPlugin(ScrollTrigger);

/** Número de WhatsApp de vendas/suporte (formato internacional, só dígitos). TODO: trocar pelo número real. */
const VELLORA_WHATSAPP = '5511999999999';

const ID_SECTIONS = ['recursos', 'como-funciona', 'planos', 'faq'] as const;

export default function LandingPage() {
  useSmoothScroll();
  useEffect(() => {
    document.title = 'Vellora - Sistema para clínicas de estética';
  }, []);

  // Recalcula as posições do ScrollTrigger quando tudo (fontes/imagens) carregar.
  useEffect(() => {
    const refresh = () => ScrollTrigger.refresh();
    if (document.readyState === 'complete') {
      refresh();
      return;
    }
    window.addEventListener('load', refresh);
    return () => window.removeEventListener('load', refresh);
  }, []);

  // Âncoras suaves no scroller real (html) — vale p/ mobile/touch, onde o
  // Lenis não roda. O index.css já força 'auto' com prefers-reduced-motion.
  useEffect(() => {
    document.documentElement.style.scrollBehavior = 'smooth';
    return () => {
      document.documentElement.style.scrollBehavior = '';
    };
  }, []);

  // Trocar idioma muda o tamanho dos textos (altura das seções) ->
  // recalcula pin/parallax depois que o novo DOM pintar.
  const lang = useI18n((s) => s.lang);
  useEffect(() => {
    const id = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => cancelAnimationFrame(id);
  }, [lang]);

  return (
    <div className="lp-root min-h-screen overflow-x-clip bg-bg text-ink">
      <Header />
      <main>
        <Hero />
        <Pains />
        <Benefits />
        <Features />
        <HowItWorks />
        <Showcases />
        <MobilePwa />
        <Testimonials />
        <Plans />
        <Faq />
        <ChooseSide />
      </main>
      <Footer />
      <FloatingControls />
      {/* Granulado sutil por cima de tudo (textura premium, não captura cliques) */}
      <div aria-hidden className="lp-grain pointer-events-none fixed inset-0 z-[5]" />
      {/* Decorative gradient blob (top) */}
      <style>{`
        .lp-hero-grad { background:
          radial-gradient(1200px 500px at 80% -10%, rgba(199,163,107,0.18), transparent 60%),
          radial-gradient(900px 500px at 0% 0%, rgba(47,94,70,0.10), transparent 55%); }
        .lp-text-shadow { text-shadow: 0 2px 12px rgba(246,244,239,0.7), 0 1px 3px rgba(0,0,0,0.18); }

        /* Borda gradiente girando ao passar o mouse (efeito premium) */
        .lp-card { position: relative; }
        .lp-ring {
          position: absolute; inset: 0; border-radius: 1rem;
          overflow: hidden; opacity: 0; transition: opacity .45s ease;
          pointer-events: none; z-index: 0;
        }
        .lp-card:hover .lp-ring { opacity: 1; }
        .lp-ring::before {
          content: ''; position: absolute; left: 50%; top: 50%;
          width: 200%; aspect-ratio: 1; transform: translate(-50%, -50%);
          background: conic-gradient(from 0deg,
            #2F5E46, #C7A36B, #FFFFFF, #C7A36B, #2F5E46, #C7A36B, #2F5E46);
          animation: lp-spin 3s linear infinite;
        }
        /* Painel interno deixa só a "borda" (2.5px) visível */
        .lp-ring::after {
          content: ''; position: absolute; inset: 2.5px;
          border-radius: 0.8rem; background: #fff;
        }
        @keyframes lp-spin { to { transform: translate(-50%, -50%) rotate(360deg); } }

        /* Título gigante vazado (contorno) atrás do trilho de recursos */
        .lp-outline { color: transparent; -webkit-text-stroke: 1.5px rgba(47,94,70,0.12); }

        /* Esconde a barra de rolagem do carrossel mobile */
        .lp-noscrollbar { scrollbar-width: none; -ms-overflow-style: none; }
        .lp-noscrollbar::-webkit-scrollbar { display: none; }

        /* Indicador "scroll" do hero */
        .lp-scrolldot { animation: lp-scrolldot 2.2s cubic-bezier(.65,0,.35,1) infinite; }
        @keyframes lp-scrolldot {
          0% { transform: translateY(-100%); opacity: 0; }
          25% { opacity: 1; }
          70% { transform: translateY(300%); opacity: 1; }
          100% { transform: translateY(300%); opacity: 0; }
        }

        /* Granulado de filme (SVG turbulence): dá textura ao creme liso */
        .lp-grain {
          opacity: 0.05;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160' viewBox='0 0 160 160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)'/%3E%3C/svg%3E");
        }
      `}</style>
    </div>
  );
}

/* ============================ Header ============================ */

function Header() {
  const t = useT();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [active, setActive] = useState<string>('');

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Scroll-spy: destaca o link da seção visível.
  useEffect(() => {
    const els = ID_SECTIONS.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    if (els.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-45% 0px -50% 0px', threshold: [0, 0.25, 0.5, 1] }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const links = [
    { href: '#recursos', label: t('lp.nav.features') },
    { href: '#como-funciona', label: t('lp.nav.how') },
    { href: '#planos', label: t('lp.nav.plans') },
    { href: '#faq', label: t('lp.nav.faq') },
  ];

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 transition-all duration-300',
        scrolled ? 'border-b border-primary-700 bg-primary shadow-elev' : 'border-b border-divider bg-white'
      )}
    >
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3 md:px-6">
        <Link to="/" className="flex items-center gap-2">
          <img loading="eager"
            src="/vellora_escrito.webp"
            width={384}
            height={109}
            alt="Vellora"
            className={cn('h-7 w-auto transition md:h-8', scrolled && 'brightness-0 invert')}
          />
        </Link>

        <nav className="ml-auto hidden items-center gap-7 lg:flex">
          {links.map((l) => {
            const isActive = active === l.href.slice(1);
            return (
              <a
                key={l.href}
                href={l.href}
                className={cn(
                  'text-sm font-semibold transition',
                  scrolled
                    ? isActive ? 'text-white' : 'text-white/70 hover:text-white'
                    : isActive ? 'text-primary' : 'text-ink-muted hover:text-primary'
                )}
              >
                {l.label}
              </a>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2 lg:ml-6">
          <Link
            to="/clinicas"
            className={cn(
              'hidden rounded-full px-4 py-2 text-sm font-bold transition sm:inline-flex',
              scrolled ? 'text-white hover:bg-white/10' : 'text-primary hover:bg-primary/5'
            )}
          >
            {t('lp.nav.client')}
          </Link>
          <Link
            to="/cadastro-clinica"
            className={cn(
              'hidden rounded-full px-4 py-2 text-sm font-bold shadow-card transition hover:opacity-90 sm:inline-flex',
              scrolled ? 'bg-white text-primary' : 'bg-primary text-white'
            )}
          >
            {t('lp.nav.cta')}
          </Link>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className={cn('rounded-lg p-2 transition lg:hidden', scrolled ? 'text-white' : 'text-primary')}
            aria-label={t('lp.nav.menu')}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {menuOpen && (
        <div className="border-t border-divider bg-bg px-4 py-4 lg:hidden">
          <nav className="flex flex-col gap-1">
            {links.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-semibold text-ink hover:bg-primary/5"
              >
                {l.label}
              </a>
            ))}
          </nav>
          <div className="mt-3 flex flex-col gap-2">
            <Link to="/clinicas" className="rounded-full border border-divider px-4 py-2.5 text-center text-sm font-bold text-primary">
              {t('lp.nav.client')}
            </Link>
            <Link to="/cadastro-clinica" className="rounded-full bg-primary px-4 py-2.5 text-center text-sm font-bold text-white">
              {t('lp.nav.cta')}
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

/* ============================ Hero ============================ */

function Hero() {
  const t = useT();
  const sectionRef = useRef<HTMLElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const words = t('lp.hero.title').split(' ');

  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const ctx = gsap.context(() => {
      const wordEls = section.querySelectorAll('[data-hero-word]');
      const fadeEls = section.querySelectorAll('[data-hero-fade]');

      const tl = gsap.timeline({ defaults: { ease: 'power4.out' } });
      tl.fromTo(
        wordEls,
        { yPercent: 125, rotate: 3, transformOrigin: '0% 100%' },
        { yPercent: 0, rotate: 0, duration: 1.15, stagger: 0.07 },
        0.05
      ).fromTo(
        fadeEls,
        { y: 26, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.9, stagger: 0.12, ease: 'power3.out' },
        0.55
      );

      if (bgRef.current) {
        gsap.fromTo(bgRef.current, { scale: 1.12 }, { scale: 1, duration: 1.8, ease: 'power2.out' });
        gsap.to(bgRef.current, {
          yPercent: 14,
          ease: 'none',
          scrollTrigger: { trigger: section, start: 'top top', end: 'bottom top', scrub: true },
        });
      }
      if (contentRef.current) {
        gsap.to(contentRef.current, {
          yPercent: -12,
          opacity: 0.2,
          ease: 'none',
          scrollTrigger: { trigger: section, start: 'top top', end: 'bottom top', scrub: true },
        });
      }
    }, section);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={sectionRef} className="relative flex min-h-screen items-center overflow-hidden pt-20">
      {/* Imagem de fundo do hero + overlay creme (mais leve à direita p/ a imagem aparecer) */}
      <div
        ref={bgRef}
        aria-hidden
        className="lp-hero-bg absolute inset-0 bg-cover bg-center will-change-transform"
      />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-bg via-bg/75 to-bg/5" />

      {/* Poeira dourada em profundidade (canvas 2D) por cima da foto, atrás do conteúdo */}
      <HeroParticles className="absolute inset-0 z-[1]" />

      <div ref={contentRef} className="relative z-10 mx-auto w-full max-w-6xl px-4 py-12 md:px-6">
        <div className="max-w-3xl">
          <span
            data-hero-fade
            className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-soft-gold/90 px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-accent backdrop-blur"
          >
            <Sparkles className="h-3.5 w-3.5" /> {t('lp.hero.badge')}
          </span>
          <h1 className="mt-6 font-display text-4xl font-bold leading-[1.1] tracking-tight text-primary sm:text-5xl md:text-6xl xl:text-7xl">
            {words.map((w, i) => {
              const isLast = i === words.length - 1;
              return (
                // px + margem negativa: itálico do Playfair vaza da caixa de
                // layout; sem essa folga a máscara corta as bordas dos glifos.
                <span key={`${w}-${i}`} className="inline-block overflow-hidden px-[0.12em] -mx-[0.12em] pb-1.5 align-bottom">
                  <span
                    data-hero-word
                    className={cn('inline-block will-change-transform', isLast && 'italic text-accent')}
                  >
                    {w}
                    {i < words.length - 1 ? '\u00A0' : ''}
                  </span>
                </span>
              );
            })}
          </h1>
          <p data-hero-fade className="lp-text-shadow mt-6 max-w-xl text-lg text-ink-muted md:text-xl">
            {t('lp.hero.subtitle')}
          </p>

          <div data-hero-fade className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Magnetic>
              {/* Leva à seção "Por onde você quer começar?" (cliente x clínica) */}
              <a
                href="#comecar"
                className="group inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-8 py-4 text-base font-bold text-white shadow-elev transition-colors hover:bg-primary-600 sm:w-auto"
              >
                {t('lp.hero.ctaPrimary')}
                <ArrowRight className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1" />
              </a>
            </Magnetic>
            <a
              href="#recursos"
              className="group inline-flex w-full items-center justify-center gap-2 rounded-full border border-primary/25 bg-white/60 px-8 py-4 text-base font-bold text-primary backdrop-blur transition hover:border-primary hover:bg-white sm:w-auto"
            >
              {t('lp.nav.features')}
              <ChevronDown className="h-5 w-5 transition-transform duration-300 group-hover:translate-y-0.5" />
            </a>
          </div>
          <p data-hero-fade className="mt-4 text-sm text-ink-muted">{t('lp.hero.note')}</p>
        </div>
      </div>

      {/* Indicador de scroll */}
      <div
        data-hero-fade
        aria-hidden
        className="pointer-events-none absolute bottom-8 left-1/2 z-10 hidden -translate-x-1/2 flex-col items-center gap-2 md:flex"
      >
        <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-ink-muted">scroll</span>
        <span className="relative block h-12 w-px overflow-hidden bg-primary/15">
          <span className="lp-scrolldot absolute left-0 top-0 h-4 w-px bg-accent" />
        </span>
      </div>
    </section>
  );
}

/* ============================ Pains (dores da clínica) ============================ */

/** Seção de identificação com as dores do dia a dia; fecha apresentando o Vellora como solução. */
function Pains() {
  const t = useT();
  const sectionRef = useRef<HTMLElement>(null);
  const items: { k: string; icon: IconeLanding }[] = [
    { k: 'p1', icon: CalendarX2 },
    { k: 'p2', icon: WhatsAppIcon },
    { k: 'p3', icon: CalendarDays },
    { k: 'p4', icon: ClipboardList },
    { k: 'p5', icon: CaixaRegistradoraIcon },
    { k: 'p6', icon: BarChart3 },
  ];

  // Efeito ligado ao scroll (scrub): cada bloco SURGE conforme a tela desce e
  // SOME ao subir — opacidade/posição amarradas ao progresso da rolagem.
  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const ctx = gsap.context(() => {
      const targets = gsap.utils.toArray<HTMLElement>(
        section.querySelectorAll('[data-pain-reveal]'),
      );
      targets.forEach((el) => {
        gsap.fromTo(
          el,
          { autoAlpha: 0, y: 28 },
          {
            autoAlpha: 1,
            y: 0,
            ease: 'none',
            scrollTrigger: {
              trigger: el,
              start: 'top 92%',
              end: 'top 60%',
              scrub: true,
            },
          },
        );
      });
    }, section);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={sectionRef} className="mx-auto mt-24 max-w-6xl px-4 md:px-6">
      <div data-pain-reveal className="mx-auto max-w-2xl text-center">
        <span className="inline-flex items-center rounded-full border border-accent/30 bg-soft-gold/60 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-accent">
          {t('lp.pain.tag')}
        </span>
        <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-primary md:text-4xl lg:text-5xl">
          {t('lp.pain.title')}
        </h2>
        <p className="mt-4 text-ink-muted md:text-lg">{t('lp.pain.subtitle')}</p>
      </div>

      <div className="mt-10 rounded-3xl border border-divider bg-white p-2 shadow-card sm:p-3">
        {/* Mobile: 1 fileira (coluna única). Desktop: 2 colunas de 3 (coluna a coluna). */}
        <ul className="grid grid-cols-1 lg:grid-flow-col lg:grid-cols-2 lg:grid-rows-3 lg:gap-x-4">
          {items.map((it, i) => {
            const Icon = it.icon;
            return (
              <li
                key={it.k}
                data-pain-reveal
                className={cn(
                  'group flex items-center gap-4 rounded-2xl px-4 py-4 transition-colors duration-300 hover:bg-soft-green/40',
                  'border-b border-divider/70 last:border-b-0',
                  i === 2 && 'lg:border-b-0', // 3º item = fim da 1ª coluna no desktop
                )}
              >
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-soft-green text-primary ring-1 ring-primary/10 transition-colors duration-300 group-hover:bg-primary group-hover:text-white">
                  <Icon className="h-5 w-5" />
                </span>
                <p className="text-sm leading-relaxed text-ink">{t(`lp.pain.${it.k}`)}</p>
              </li>
            );
          })}
        </ul>
      </div>

      <div
        data-pain-reveal
        className="mt-8 flex items-center justify-center gap-3 rounded-2xl bg-soft-green p-6 text-center"
      >
        <Sparkles className="h-5 w-5 shrink-0 text-primary" />
        <p className="font-display text-lg font-bold text-primary md:text-xl">{t('lp.pain.solution')}</p>
      </div>
    </section>
  );
}

/* ============================ Features (scroll lateral) ============================ */

/**
 * Seção #recursos com scroll horizontal: no desktop a seção é "pinada" e o
 * trilho de cards anda lateralmente conforme o usuário rola (GSAP ScrollTrigger);
 * no mobile vira um carrossel nativo com snap.
 */
function Features() {
  const t = useT();
  const sectionRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const counterRef = useRef<HTMLSpanElement>(null);

  const feats: { k: string; icon: IconeLanding }[] = [
    { k: 'agenda', icon: CalendarDays },
    { k: 'whatsapp', icon: WhatsAppIcon },
    { k: 'prontuario', icon: ClipboardList },
    { k: 'fotos', icon: Camera },
    { k: 'caixa', icon: CaixaRegistradoraIcon },
    { k: 'relatorios', icon: BarChart3 },
    { k: 'pagamento', icon: CreditCard },
    { k: 'pacotes', icon: Package },
  ];
  const total = feats.length;

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const track = trackRef.current;
    if (!section || !track) return;

    const mm = gsap.matchMedia();
    mm.add('(min-width: 1024px)', () => {
      const dist = () => Math.max(0, track.scrollWidth - window.innerWidth);

      const tween = gsap.to(track, {
        x: () => -dist(),
        ease: 'none',
        scrollTrigger: {
          trigger: section,
          start: 'top top',
          end: () => `+=${dist()}`,
          pin: true,
          scrub: 1,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            if (barRef.current) barRef.current.style.transform = `scaleX(${self.progress})`;
            if (counterRef.current) {
              const n = Math.min(total, Math.floor(self.progress * total) + 1);
              counterRef.current.textContent = String(n).padStart(2, '0');
            }
          },
        },
      });

      // A11y: Tab até um card fora da tela leva o scroll da janela ao ponto do
      // pin em que ele aparece (overflow-x-clip impede o scroll nativo do foco).
      const st = tween.scrollTrigger;
      const onFocusIn = (e: FocusEvent) => {
        const card = (e.target as HTMLElement).closest<HTMLElement>('[data-feat-card]');
        if (!card || !st) return;
        // Translação necessária p/ o card caber na tela, clampada ao range do pin
        const offset = Math.min(
          dist(),
          Math.max(0, card.offsetLeft + card.offsetWidth - window.innerWidth + 24)
        );
        st.scroll(st.start + offset);
      };
      track.addEventListener('focusin', onFocusIn);

      // Cards entram juntos (com stagger) quando a SEÇÃO aparece — não dependem
      // do pin engatar/scrubar, então não ficam invisíveis ao chegar na seção.
      // (gsap.matchMedia faz o cleanup desta animação no revert.)
      gsap.from(track.querySelectorAll('[data-feat-card]'), {
        y: 48,
        opacity: 0,
        duration: 0.6,
        ease: 'power3.out',
        stagger: 0.08,
        scrollTrigger: { trigger: section, start: 'top 80%', once: true },
      });

      return () => track.removeEventListener('focusin', onFocusIn);
    });
    return () => mm.revert();
  }, [total]);

  return (
    // A âncora fica num wrapper FORA do elemento pinado: o ScrollTrigger insere
    // o pin-spacer aqui dentro, então o topo do wrapper nunca se move e os
    // links #recursos (header/footer) sempre aterrissam no início do trilho.
    <div id="recursos" className="scroll-mt-24 lg:scroll-mt-0">
    <section
      ref={sectionRef}
      className="relative mt-24 overflow-x-clip lg:mt-32 lg:flex lg:h-screen lg:flex-col lg:justify-center lg:pt-16 [@media(max-height:780px)]:lg:justify-start"
    >
      <div className="relative mx-auto w-full max-w-6xl px-4 md:px-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-xl">
            <span className="inline-flex items-center rounded-full border border-accent/30 bg-soft-gold/60 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-accent">
              {t('lp.feat.tag')}
            </span>
            <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-primary md:text-4xl lg:text-5xl">{t('lp.feat.title')}</h2>
            <p className="mt-4 text-ink-muted md:text-lg">{t('lp.feat.subtitle')}</p>
          </div>

          {/* Contador + barra de progresso do trilho (desktop) */}
          <div className="hidden flex-col items-end gap-2 lg:flex">
            <p className="font-display text-2xl font-bold text-primary">
              <span ref={counterRef}>01</span>
              <span className="text-ink-muted/60"> / {String(total).padStart(2, '0')}</span>
            </p>
            <span className="block h-[2px] w-44 overflow-hidden rounded bg-primary/10">
              <span ref={barRef} className="block h-full w-full origin-left scale-x-0 bg-accent" />
            </span>
          </div>
        </div>
      </div>

      {/* Trilho: carrossel nativo (mobile) / translateX via ScrollTrigger (desktop) */}
      <div className="lp-noscrollbar mt-10 snap-x snap-mandatory max-lg:overflow-x-auto lg:mt-12 lg:overflow-visible [@media(max-height:780px)]:lg:mt-8">
        <div
          ref={trackRef}
          className="flex w-max items-stretch gap-4 px-4 md:px-6 lg:gap-6 lg:pl-[max(1.5rem,(100vw_-_72rem)/2_+_1.5rem)] lg:pr-[10vw] lg:will-change-transform"
        >
          {feats.map((f, i) => {
            const Icon = f.icon;
            return (
              <div
                key={f.k}
                data-feat-card
                className="group relative flex min-h-[380px] w-[78vw] max-w-[340px] shrink-0 snap-center flex-col justify-between overflow-hidden rounded-3xl border border-divider bg-white p-6 shadow-card transition-colors duration-500 hover:border-primary hover:bg-primary sm:w-[360px] sm:max-w-none lg:min-h-[min(440px,55vh)] lg:w-[380px] lg:p-8"
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute -right-2 -top-6 select-none font-display text-[7rem] font-bold leading-none text-primary/5 transition-colors duration-500 group-hover:text-white/10 lg:text-[8.5rem]"
                >
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="relative inline-flex w-fit rounded-2xl bg-soft-green p-3.5 text-primary transition-colors duration-500 group-hover:bg-white/10 group-hover:text-accent-bright">
                  <Icon className="h-7 w-7" />
                </span>
                <div className="relative">
                  <h3 className="font-display text-2xl font-bold text-primary transition-colors duration-500 group-hover:text-white">
                    {t(`lp.feat.${f.k}.t`)}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-muted transition-colors duration-500 group-hover:text-white/75">
                    {t(`lp.feat.${f.k}.d`)}
                  </p>
                </div>
              </div>
            );
          })}

          {/* Card final de CTA */}
          <Link
            to="/cadastro-clinica"
            data-feat-card
            className="group relative flex min-h-[380px] w-[78vw] max-w-[340px] shrink-0 snap-center flex-col items-start justify-between overflow-hidden rounded-3xl bg-primary p-6 text-white shadow-elev sm:w-[360px] sm:max-w-none lg:min-h-[min(440px,55vh)] lg:w-[380px] lg:p-8"
          >
            <div
              aria-hidden
              className="pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full bg-accent/25 blur-3xl transition-transform duration-700 group-hover:scale-150"
            />
            <Sparkles className="h-8 w-8 text-accent-bright" />
            <div className="relative">
              <p className="font-display text-3xl font-bold leading-snug text-white">{t('lp.final.title')}</p>
              <span className="mt-6 inline-flex items-center gap-2 rounded-full bg-accent px-6 py-3 text-sm font-bold transition-all duration-300 group-hover:gap-3">
                {t('lp.nav.ctaFull')} <ArrowRight className="h-4 w-4" />
              </span>
            </div>
          </Link>
        </div>
      </div>
    </section>
    </div>
  );
}

/* ============================ How it works ============================ */

function HowItWorks() {
  const t = useT();
  const steps = ['s1', 's2', 's3'];
  return (
    <section id="como-funciona" className="mx-auto mt-24 max-w-6xl scroll-mt-24 px-4 md:px-6">
      <SectionHeading tag={t('lp.how.tag')} title={t('lp.how.title')} subtitle={t('lp.how.subtitle')} />
      <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
        {steps.map((s, i) => (
          <Reveal key={s} delay={i * 120} className="lp-card relative rounded-2xl border border-divider bg-white p-6 pt-8 text-center shadow-card transition-shadow duration-300 hover:shadow-elev">
            <span className="lp-ring" aria-hidden />
            <span className="absolute -top-4 left-1/2 z-10 inline-flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full bg-primary font-display text-base font-bold text-white">
              {i + 1}
            </span>
            <div className="relative z-10">
              <h3 className="mt-3 font-display text-lg font-bold text-primary">{t(`lp.how.${s}.t`)}</h3>
              <p className="mt-1 text-sm text-ink-muted">{t(`lp.how.${s}.d`)}</p>
            </div>
          </Reveal>
        ))}
      </div>
      <Reveal className="mt-8 flex justify-center">
        <p className="inline-flex max-w-full items-center gap-2 rounded-2xl bg-soft-green px-5 py-3 text-left text-sm font-semibold text-primary">
          <Check className="h-4 w-4 shrink-0 text-accent" /> {t('lp.how.note')}
        </p>
      </Reveal>
    </section>
  );
}

/* ============================ Showcases ============================ */

function Showcases() {
  const t = useT();
  const sectionRef = useRef<HTMLElement>(null);
  const rows = [
    { k: 'agenda', src: '/landing/agenda.png' },
    { k: 'whatsapp', src: '/landing/whatsapp.png' },
    { k: 'financeiro', src: '/landing/financeiro.png' },
    { k: 'prontuario', src: '/landing/prontuario.png' },
    { k: 'fotos', src: '/landing/fotos.png' },
  ];

  // Parallax sutil das imagens dentro das molduras
  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const ctx = gsap.context(() => {
      section.querySelectorAll('[data-parallax]').forEach((el) => {
        gsap.fromTo(
          el,
          { yPercent: -6, scale: 1.15 },
          {
            yPercent: 6,
            scale: 1.15,
            ease: 'none',
            scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true },
          }
        );
      });
    }, section);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={sectionRef} className="mx-auto mt-24 max-w-6xl px-4 md:px-6">
      <div className="space-y-20">
        {rows.map((r, i) => (
          <Reveal key={r.k} className="grid items-center gap-8 md:grid-cols-2 md:gap-12">
            <div className={cn('order-2', i % 2 === 1 ? 'md:order-2' : 'md:order-1')}>
              <BrowserFrame>
                <div data-parallax className="will-change-transform">
                  <Shot src={r.src} alt={t(`lp.show.${r.k}.t`)} label={t(`lp.show.${r.k}.t`)} />
                </div>
              </BrowserFrame>
            </div>
            <div className={cn('order-1', i % 2 === 1 ? 'md:order-1' : 'md:order-2')}>
              <span className="inline-flex items-center rounded-full border border-accent/30 bg-soft-gold/60 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-accent">
                {t(`lp.show.${r.k}.tag`)}
              </span>
              <h3 className="mt-4 font-display text-2xl font-bold tracking-tight text-primary md:text-3xl lg:text-4xl">
                {t(`lp.show.${r.k}.t`)}
              </h3>
              <p className="mt-4 text-ink-muted md:text-lg">{t(`lp.show.${r.k}.d`)}</p>
              <p className="mt-5 inline-flex items-center gap-2 rounded-full bg-soft-green px-4 py-2 text-sm font-semibold text-primary">
                <Check className="h-4 w-4 shrink-0 text-accent" /> {t(`lp.show.${r.k}.proof`)}
              </p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ============================ Choose side (cliente x clínica) ============================ */

/**
 * Seção final unificada: dois caminhos lado a lado, bem distintos —
 * o lado do CLIENTE (claro, encontra/agenda) e o lado da CLÍNICA (escuro,
 * cadastra a clínica / trial). Junta o antigo B2C com o CTA final.
 */
function ChooseSide() {
  const t = useT();
  const clientBenefits = ['b1', 'b2', 'b3', 'b4'];
  return (
    <section id="comecar" className="mx-auto mt-24 max-w-6xl scroll-mt-24 px-4 md:px-6">
      <SectionHeading tag={t('lp.choose.tag')} title={t('lp.choose.title')} subtitle={t('lp.choose.subtitle')} />

      <div className="mt-10 grid items-stretch gap-6 lg:grid-cols-2">
        {/* ---------- Lado CLIENTE (claro) ---------- */}
        <Reveal className="flex h-full flex-col rounded-3xl border border-divider bg-white p-8 shadow-card md:p-10">
          <span className="inline-flex w-fit items-center gap-2 rounded-full bg-soft-green px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-primary">
            <Smartphone className="h-3.5 w-3.5" /> {t('lp.client.tag')}
          </span>
          <h3 className="mt-5 font-display text-2xl font-bold text-primary md:text-3xl">{t('lp.client.title')}</h3>
          <p className="mt-3 text-ink-muted">{t('lp.client.subtitle')}</p>

          <ul className="mt-6 grid flex-1 gap-3 sm:grid-cols-2">
            {clientBenefits.map((b) => (
              <li key={b} className="flex items-start gap-2.5 rounded-2xl bg-soft-green/50 p-3.5">
                <Check className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <span className="text-sm text-ink">{t(`lp.client.${b}`)}</span>
              </li>
            ))}
          </ul>

          <Link
            to="/clinicas"
            className="mt-8 inline-flex items-center justify-center gap-2 rounded-full bg-primary px-7 py-3.5 text-base font-bold text-white shadow-elev transition hover:opacity-90"
          >
            {t('lp.client.cta')} <ArrowRight className="h-5 w-5" />
          </Link>
        </Reveal>

        {/* ---------- Lado CLÍNICA (escuro) ---------- */}
        <Reveal
          delay={120}
          className="relative flex h-full flex-col overflow-hidden rounded-3xl bg-primary p-8 text-white shadow-elev md:p-10"
        >
          <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-accent/20 blur-3xl" />
          <div className="relative">
            <span className="inline-flex w-fit items-center gap-2 rounded-full bg-accent px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-white">
              <Sparkles className="h-3.5 w-3.5" /> {t('lp.trial.badge')}
            </span>
            <h3 className="mt-5 font-display text-2xl font-bold text-white md:text-3xl">{t('lp.final.title')}</h3>
            <p className="mt-3 text-white/80">{t('lp.final.subtitle')}</p>
          </div>

          <div className="relative mt-auto flex flex-col gap-3 pt-8">
            <Link
              to="/cadastro-clinica"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-accent px-7 py-3.5 text-base font-bold text-white shadow-elev transition hover:opacity-90"
            >
              {t('lp.final.ctaPrimary')} <ArrowRight className="h-5 w-5" />
            </Link>
            <Link
              to="/clinicas"
              className="inline-flex items-center justify-center rounded-full border border-white/25 px-7 py-3.5 text-base font-bold text-white transition hover:bg-white/10"
            >
              {t('lp.final.ctaSecondary')}
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ============================ Plans ============================ */

type Cycle = 'mensal' | 'semestral' | 'anual';

function Plans() {
  const t = useT();
  const [cycle, setCycle] = useState<Cycle>('anual');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data: planos = [], isLoading } = useQuery({
    queryKey: ['landing', 'planos'],
    queryFn: () => subscriptionsRepo.listAtivos(),
    staleTime: 5 * 60 * 1000,
  });
  // Preços por ciclo (fonte única: planos_precos_ciclo) — mesma fonte do cadastro.
  const { data: precos = [] } = useQuery({
    queryKey: ['landing', 'precosCiclo'],
    queryFn: () => subscriptionsRepo.listPrecosCiclo(),
    staleTime: 5 * 60 * 1000,
  });
  // Preço de um plano no ciclo escolhido; cai no preço-base do plano se não houver linha.
  const priceOf = (plano: PlanoModel, c: Cycle): { mensal: number; original: number | null } => {
    const row = precos.find((x) => x.planoId === plano.id && x.ciclo === c);
    if (row) return { mensal: row.precoMensal, original: row.precoMensalOriginal };
    return { mensal: plano.precoMensal, original: plano.precoOriginal };
  };

  const cycles: { key: Cycle; label: string; badge?: string }[] = [
    { key: 'mensal', label: t('lp.plans.monthly') },
    { key: 'semestral', label: t('lp.plans.semestral') },
    { key: 'anual', label: t('lp.plans.annual'), badge: t('lp.plans.annualBadge') },
  ];

  return (
    <section id="planos" className="relative mt-24 scroll-mt-24 overflow-hidden bg-primary py-20">
      {/* Brilhos decorativos */}
      <div aria-hidden className="pointer-events-none absolute -left-24 top-10 h-72 w-72 rounded-full bg-accent/15 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -right-24 bottom-0 h-72 w-72 rounded-full bg-white/10 blur-3xl" />

      <div className="relative mx-auto max-w-6xl px-4 md:px-6">
        {/* Cabeçalho (contraste no verde) */}
        <Reveal className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center rounded-full border border-accent/40 bg-white/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-accent-bright backdrop-blur">
            {t('lp.plans.tag')}
          </span>
          <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-white md:text-4xl lg:text-5xl">{t('lp.plans.title')}</h2>
          <p className="mt-4 text-white/75 md:text-lg">{t('lp.plans.subtitle')}</p>
        </Reveal>

        {/* Toggle mensal / semestral / anual (rola na horizontal em telas estreitas) */}
        <div className="mt-8 flex justify-center px-4">
          <div className="lp-noscrollbar max-w-full overflow-x-auto">
            <div className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 p-1 backdrop-blur">
              {cycles.map((c) => {
                const on = cycle === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setCycle(c.key)}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition sm:gap-2 sm:px-4 sm:text-sm',
                      on ? 'bg-accent text-white shadow-card' : 'text-white/70 hover:text-white'
                    )}
                  >
                    {c.label}
                    {c.badge && (
                      <span className="rounded-full bg-primary px-1.5 py-0.5 text-[9px] font-bold text-white ring-1 ring-white/30 sm:text-[10px]">
                        {c.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-80 animate-pulse rounded-2xl bg-white/10" />
            ))}
          </div>
        ) : planos.length === 0 ? (
          <p className="mt-10 text-center text-white/75">{t('lp.plans.empty')}</p>
        ) : (
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {planos.map((p, i) => (
              <Reveal key={p.id} delay={i * 100} className="h-full">
                <PlanCard
                  plano={p}
                  cycle={cycle}
                  price={priceOf(p, cycle)}
                  selected={selectedId === p.id}
                  popular={planos.length > 2 && i === Math.floor(planos.length / 2)}
                  onSelect={() => setSelectedId(p.id)}
                />
              </Reveal>
            ))}
          </div>
        )}
        <p className="mt-6 text-center text-xs text-white/60">{t('lp.plans.footnote')}</p>
      </div>
    </section>
  );
}

function PlanCard({
  plano,
  cycle,
  price,
  selected,
  popular = false,
  onSelect,
}: {
  plano: PlanoModel;
  cycle: Cycle;
  price: { mensal: number; original: number | null };
  selected: boolean;
  popular?: boolean;
  onSelect: () => void;
}) {
  const t = useT();
  const value = price.mensal; // preço mensal-equivalente do ciclo (planos_precos_ciclo)
  const full = price.original; // valor cheio p/ riscado (quando há promoção)
  const showStruck = full != null && full > value;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={cn(
        'relative flex h-full cursor-pointer flex-col rounded-2xl border bg-white p-6 shadow-card transition-all duration-300',
        'ring-offset-2 ring-offset-primary',
        selected
          ? 'border-accent ring-2 ring-accent shadow-elev -translate-y-0.5'
          : popular
            ? 'border-accent/40 ring-1 ring-accent/30 shadow-elev'
            : 'border-transparent hover:-translate-y-0.5 hover:shadow-elev hover:ring-2 hover:ring-accent/40'
      )}
    >
      {selected ? (
        <span className="absolute -top-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-white shadow-card">
          <Check className="h-3 w-3" /> {t('lp.plans.cta')}
        </span>
      ) : popular ? (
        <span className="absolute -top-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-primary shadow-card ring-1 ring-accent/40">
          <Star className="h-3 w-3 fill-current text-accent" /> {t('lp.plans.popular')}
        </span>
      ) : null}
      <h3 className="font-display text-xl font-bold text-primary">{plano.nome}</h3>
      {plano.descricao && <p className="mt-1 text-sm text-ink-muted">{plano.descricao}</p>}

      <div className="mt-5">
        {showStruck && full != null && (
          <div className="mb-1 flex items-center gap-2">
            <span className="text-sm font-semibold text-ink-muted line-through">{currency(full)}</span>
            <span className="rounded-full bg-soft-gold px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">
              {t('lp.plans.promo')}
            </span>
          </div>
        )}
        <p>
          <span className="font-display text-4xl font-bold text-primary">{currency(value)}</span>
          <span className="ml-1 text-sm text-ink-muted">{t('lp.plans.perMonth')}</span>
        </p>
        {cycle === 'semestral' && (
          <p className="mt-1 text-xs text-ink-muted">{t('lp.plans.billedSemiannually')} {currency(value * 6)}</p>
        )}
        {cycle === 'anual' && (
          <p className="mt-1 text-xs text-ink-muted">{t('lp.plans.billedAnnually')} {currency(value * 12)}</p>
        )}
      </div>

      <ul className="mt-5 flex-1 space-y-2">
        {plano.recursos.map((r, i) => (
          <li key={i} className="flex items-start gap-2 text-sm text-ink">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
            {r}
          </li>
        ))}
      </ul>

      <Link
        to="/cadastro-clinica"
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'mt-6 inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold transition',
          selected ? 'bg-accent text-white hover:opacity-90' : 'border border-primary/20 text-primary hover:bg-primary/5'
        )}
      >
        {t('lp.plans.cta')} <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
}

/* ============================ FAQ ============================ */

function Faq() {
  const t = useT();
  const ids = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9', 'q10'];
  const [open, setOpen] = useState<string | null>('q1');
  return (
    <section id="faq" className="mx-auto mt-24 max-w-3xl scroll-mt-24 px-4 md:px-6">
      <SectionHeading tag={t('lp.faq.tag')} title={t('lp.faq.title')} subtitle={t('lp.faq.subtitle')} />
      <div className="mt-8 space-y-3">
        {ids.map((id, i) => {
          const isOpen = open === id;
          return (
            <Reveal
              key={id}
              delay={i * 70}
              className={cn(
                'overflow-hidden rounded-2xl border bg-white transition-all duration-300',
                isOpen
                  ? 'border-accent shadow-elev ring-1 ring-accent/30'
                  : 'border-divider hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-card'
              )}
            >
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : id)}
                className="group flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
                aria-expanded={isOpen}
              >
                <span className={cn('font-semibold transition-colors duration-300', isOpen ? 'text-accent' : 'text-primary')}>
                  {t(`lp.faq.${id}.q`)}
                </span>
                <span
                  className={cn(
                    'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all duration-300',
                    isOpen
                      ? 'rotate-180 bg-accent text-white shadow-card'
                      : 'bg-soft-gold text-accent group-hover:scale-110'
                  )}
                >
                  <ChevronDown className="h-4 w-4" />
                </span>
              </button>
              {/* Abre/fecha com animação suave de altura (grid 0fr -> 1fr) */}
              <div
                className={cn(
                  'grid transition-all duration-300 ease-out',
                  isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                )}
              >
                <div className="overflow-hidden">
                  <p
                    className={cn(
                      'px-5 pb-5 text-sm text-ink-muted transition-all duration-500',
                      isOpen ? 'translate-y-0' : '-translate-y-1'
                    )}
                  >
                    {t(`lp.faq.${id}.a`)}
                  </p>
                </div>
              </div>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}

/* ============================ Benefits ============================ */

function Benefits() {
  const t = useT();
  const items = [
    { icon: Clock, k: 'b1' },
    { icon: CalendarX2, k: 'b2' },
    { icon: TrendingUp, k: 'b3' },
  ];
  return (
    <section className="relative mx-auto mt-24 max-w-6xl px-4 md:px-6">
      {/* Glow decorativo */}
      <div aria-hidden className="pointer-events-none absolute -top-24 right-0 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />
      <SectionHeading tag={t('lp.ben.tag')} title={t('lp.ben.title')} subtitle={t('lp.ben.subtitle')} />
      <div className="relative mt-10 grid gap-4 md:grid-cols-3 lg:gap-6">
        {items.map((it, i) => {
          const Icon = it.icon;
          return (
            <Reveal
              key={it.k}
              delay={i * 100}
              className="rounded-3xl border border-divider bg-white p-8 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-accent/40 hover:shadow-elev"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex shrink-0 rounded-2xl bg-soft-green p-3 text-primary">
                  <Icon className="h-7 w-7" />
                </span>
                <h3 className="font-display text-xl font-bold text-primary">{t(`lp.ben.${it.k}.t`)}</h3>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-ink-muted">{t(`lp.ben.${it.k}.d`)}</p>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}

/* ============================ Mobile / PWA ============================ */

function MobilePwa() {
  const t = useT();
  const [tab, setTab] = useState<'android' | 'ios'>('android');

  const steps = {
    android: [
      { text: t('lp.pwa.android.s1'), img: '/landing/pwa-android-1.png' },
      { text: t('lp.pwa.android.s2'), img: '/landing/pwa-android-2.png' },
      { text: t('lp.pwa.android.s3'), img: '/landing/pwa-android-3.png' },
    ],
    ios: [
      { text: t('lp.pwa.ios.s1'), img: '/landing/pwa-ios-1.png' },
      { text: t('lp.pwa.ios.s2'), img: '/landing/pwa-ios-2.png' },
      { text: t('lp.pwa.ios.s3'), img: '/landing/pwa-ios-3.png' },
    ],
  };

  return (
    <section className="mt-24 bg-soft-green/40 py-20">
      <div className="mx-auto max-w-6xl px-4 md:px-6">
        {/* Header centralizado */}
        <Reveal className="mx-auto mb-12 max-w-2xl text-center">
          <span className="inline-flex items-center rounded-full border border-accent/30 bg-soft-gold/60 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-accent">
            {t('lp.pwa.tag')}
          </span>
          <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-primary md:text-4xl lg:text-5xl">
            {t('lp.pwa.title')}
          </h2>
          <p className="mt-4 text-ink-muted md:text-lg">{t('lp.pwa.subtitle')}</p>
        </Reveal>

        <div className="grid items-center gap-12 md:grid-cols-2">
          {/* Celular — imagem a ser substituída futuramente */}
          <Reveal className="flex justify-center">
            <PhoneFrame>
              <Shot src="/landing/mobile.png" alt={t('lp.pwa.title')} label={t('lp.pwa.title')} aspectClass="aspect-[9/19]" />
            </PhoneFrame>
          </Reveal>

          {/* Passo a passo */}
          <Reveal>
            {/* Tabs Android / iOS */}
            <div className="mb-8 inline-flex gap-1 rounded-full bg-white/70 p-1 shadow-card backdrop-blur-sm">
              {(['android', 'ios'] as const).map((os) => (
                <button
                  key={os}
                  type="button"
                  onClick={() => setTab(os)}
                  className={cn(
                    'rounded-full px-5 py-2 text-sm font-semibold transition-all duration-200',
                    tab === os ? 'bg-primary text-white shadow-sm' : 'text-ink-muted hover:text-ink'
                  )}
                >
                  {t(`lp.pwa.${os}`)}
                </button>
              ))}
            </div>

            {/* Passos numerados com imagem abaixo do texto */}
            <ol>
              {steps[tab].map((step, i) => {
                const isLast = i === steps[tab].length - 1;
                return (
                  <li key={`${tab}-${i}`} className="flex gap-5">
                    {/* Número + linha vertical */}
                    <div className="flex flex-col items-center">
                      <span
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-sm font-black',
                          isLast ? 'bg-accent text-white' : 'bg-primary text-white'
                        )}
                      >
                        {isLast ? <Check className="h-4 w-4" /> : i + 1}
                      </span>
                      {!isLast && <div className="my-3 w-px flex-1 bg-primary/20" />}
                    </div>
                    {/* Texto + imagem do passo */}
                    <div className={cn('flex-1', isLast ? 'pb-0' : 'pb-6')}>
                      <p
                        className={cn(
                          'pt-1.5 text-sm leading-relaxed',
                          isLast ? 'font-semibold text-primary' : 'text-ink'
                        )}
                      >
                        {step.text}
                      </p>
                      <div className="mt-3">
                        <PwaStepImage src={step.img} step={i + 1} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>

            {/* Nota final */}
            <div className="mt-6 inline-flex items-center gap-2 rounded-xl bg-white/80 px-4 py-3 shadow-card">
              <Smartphone className="h-4 w-4 shrink-0 text-primary" />
              <span className="text-xs font-semibold text-ink">{t('lp.pwa.done')}</span>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function PhoneFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-[230px] rounded-[2.2rem] border-[10px] border-primary bg-primary shadow-elev">
      <div className="overflow-hidden rounded-[1.5rem] bg-white">{children}</div>
    </div>
  );
}

function PwaStepImage({ src, step }: { src: string; step: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="w-48 overflow-hidden rounded-2xl border border-divider bg-white shadow-card" style={{ aspectRatio: '16/9' }}>
      {failed ? (
        <div className="flex h-full flex-col items-center justify-center gap-1 p-2 text-center">
          <Camera className="h-5 w-5 text-ink/20" />
          <span className="text-[10px] leading-tight text-ink/30">passo {step}</span>
        </div>
      ) : (
        <img loading="lazy" decoding="async"
          src={src}
          alt={`Passo ${step}`}
          className="h-full w-full object-cover object-top"
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

/* ============================ Testimonials ============================ */

function Testimonials() {
  const t = useT();
  const ids = ['t1', 't2', 't3'];
  return (
    <section className="relative mx-auto mt-24 max-w-6xl px-4 md:px-6">
      {/* Glows decorativos */}
      <div aria-hidden className="pointer-events-none absolute -left-24 top-1/3 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -right-24 bottom-0 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />

      <SectionHeading tag={t('lp.tst.tag')} title={t('lp.tst.title')} subtitle={t('lp.tst.subtitle')} />

      <div className="relative mt-12 grid items-stretch gap-5 md:grid-cols-3 lg:gap-6">
        {ids.map((id, i) => {
          // Card do meio destacado em verde (hierarquia visual)
          const featured = i === 1;
          return (
            <Reveal
              key={id}
              delay={i * 120}
              className={cn(
                'group relative flex h-full flex-col overflow-hidden rounded-3xl p-8 transition-all duration-300 hover:-translate-y-1',
                featured
                  ? 'bg-primary text-white shadow-elev lg:-translate-y-3 lg:hover:-translate-y-4'
                  : 'border border-divider bg-white shadow-card hover:border-accent/40 hover:shadow-elev'
              )}
            >
              {/* Aspas gigantes decorativas */}
              <span
                aria-hidden
                className={cn(
                  'pointer-events-none absolute -top-8 right-4 select-none font-display text-[9rem] leading-none',
                  featured ? 'text-white/10' : 'text-soft-gold'
                )}
              >
                “
              </span>
              {featured && (
                <div aria-hidden className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-accent/25 blur-3xl" />
              )}

              <div className="relative flex items-center justify-between gap-2">
                <div className="flex gap-1 text-accent">
                  {Array.from({ length: 5 }).map((_, s) => (
                    <Star key={s} className="h-4 w-4 fill-current" />
                  ))}
                </div>
                <span
                  className={cn(
                    'rounded-full px-2.5 py-1 text-xs font-bold',
                    featured ? 'bg-white/15 text-white' : 'bg-soft-gold text-accent'
                  )}
                >
                  {t(`lp.tst.${id}.metric`)}
                </span>
              </div>

              <p
                className={cn(
                  'relative mt-5 flex-1 font-display text-lg italic leading-relaxed',
                  featured ? 'text-white/95' : 'text-ink'
                )}
              >
                “{t(`lp.tst.${id}.quote`)}”
              </p>

              <div className={cn('relative mt-6 border-t pt-5', featured ? 'border-white/15' : 'border-divider')}>
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-display text-lg font-bold',
                      featured
                        ? 'bg-accent text-white'
                        : 'bg-gradient-to-br from-soft-green to-soft-gold text-primary'
                    )}
                  >
                    {t(`lp.tst.${id}.name`).charAt(0)}
                  </span>
                  <div>
                    <p className={cn('text-sm font-bold', featured ? 'text-white' : 'text-primary')}>
                      {t(`lp.tst.${id}.name`)}
                    </p>
                    <p className={cn('text-xs', featured ? 'text-white/70' : 'text-ink-muted')}>
                      {t(`lp.tst.${id}.specialty`)} · {t(`lp.tst.${id}.role`)}
                    </p>
                  </div>
                </div>
              </div>
            </Reveal>
          );
        })}
      </div>
      <p className="relative mt-8 text-center text-xs text-ink-muted/70">{t('lp.tst.note')}</p>
    </section>
  );
}

/* ============================ Floating controls (idioma + WhatsApp) ============================ */

function FloatingControls() {
  const t = useT();
  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-center gap-3">
      <LanguageSwitcher round />
      <a
        href={`https://wa.me/${VELLORA_WHATSAPP}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('lp.wa.aria')}
        title={t('lp.wa.aria')}
        className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-elev transition hover:scale-105"
      >
        <WhatsAppIcon className="h-8 w-8" />
      </a>
    </div>
  );
}

/* ============================ Footer ============================ */

function Footer() {
  const t = useT();
  return (
    <footer className="mt-24 border-t border-primary-700 bg-primary text-white">
      <div className="mx-auto max-w-6xl px-4 py-12 md:px-6">
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="max-w-sm">
            <img loading="lazy" decoding="async" src="/vellora_escrito.webp" width={384} height={109} alt="Vellora" className="h-8 w-auto brightness-0 invert" />
            <p className="mt-3 text-sm text-white/70">{t('lp.footer.tagline')}</p>
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            <FooterCol title={t('lp.footer.product')}>
              <FooterA href="#recursos">{t('lp.nav.features')}</FooterA>
              <FooterA href="#planos">{t('lp.nav.plans')}</FooterA>
              <FooterA href="#faq">{t('lp.nav.faq')}</FooterA>
            </FooterCol>
            <FooterCol title={t('lp.footer.account')}>
              <FooterLink to="/cadastro-clinica">{t('lp.nav.cta')}</FooterLink>
              <FooterLink to="/clinicas">{t('lp.client.cta')}</FooterLink>
              <FooterLink to="/login">{t('lp.nav.login')}</FooterLink>
            </FooterCol>
            <FooterCol title={t('lp.footer.legal')}>
              <FooterLink to="/privacidade">{t('legal.privacy')}</FooterLink>
              <FooterLink to="/termos">{t('legal.terms')}</FooterLink>
              <FooterLink to="/status">{t('status.title')}</FooterLink>
            </FooterCol>
          </div>
        </div>
        <p className="mt-10 border-t border-white/15 pt-6 text-center text-xs text-white/60">
          {t('lp.footer.rights')}
        </p>
      </div>
    </footer>
  );
}

function FooterCol({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="eyebrow mb-3">{title}</p>
      <ul className="space-y-2">{children}</ul>
    </div>
  );
}
function FooterA({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <li>
      <a href={href} className="text-sm text-white/70 transition hover:text-white">{children}</a>
    </li>
  );
}
function FooterLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <li>
      <Link to={to} className="text-sm text-white/70 transition hover:text-white">{children}</Link>
    </li>
  );
}

/* ============================ Shared ============================ */

/** Envoltório "magnético": o conteúdo acompanha levemente o cursor (desktop). */
function Magnetic({
  children,
  strength = 0.25,
  className,
}: {
  children: React.ReactNode;
  strength?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(pointer: coarse)').matches) return;

    const xTo = gsap.quickTo(el, 'x', { duration: 0.5, ease: 'power3' });
    const yTo = gsap.quickTo(el, 'y', { duration: 0.5, ease: 'power3' });
    const onMove = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      xTo((e.clientX - (r.left + r.width / 2)) * strength);
      yTo((e.clientY - (r.top + r.height / 2)) * strength);
    };
    const onLeave = () => {
      xTo(0);
      yTo(0);
    };
    el.addEventListener('mousemove', onMove);
    el.addEventListener('mouseleave', onLeave);
    return () => {
      el.removeEventListener('mousemove', onMove);
      el.removeEventListener('mouseleave', onLeave);
      gsap.set(el, { x: 0, y: 0 });
    };
  }, [strength]);

  return (
    <div ref={ref} className={cn('inline-flex w-full will-change-transform sm:w-auto', className)}>
      {children}
    </div>
  );
}

/** Revela o conteúdo (fade + slide-up) quando entra na viewport. */
function Reveal({
  children,
  className,
  delay = 0,
  as: Tag = 'div',
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  as?: 'div' | 'li';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (shown) return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shown]);

  return (
    <Tag
      ref={ref as any}
      className={cn(
        'transition-all duration-700 ease-out',
        shown ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0',
        className
      )}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </Tag>
  );
}

function SectionHeading({ tag, title, subtitle }: { tag: string; title: string; subtitle: string }) {
  return (
    <Reveal className="mx-auto max-w-2xl text-center">
      <span className="inline-flex items-center rounded-full border border-accent/30 bg-soft-gold/60 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-accent">
        {tag}
      </span>
      <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-primary md:text-4xl lg:text-5xl">{title}</h2>
      <p className="mt-4 text-ink-muted md:text-lg">{subtitle}</p>
    </Reveal>
  );
}

function BrowserFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-divider bg-white shadow-elev">
      <div className="flex items-center gap-1.5 border-b border-divider bg-bg px-4 py-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-status-error/60" />
        <span className="h-2.5 w-2.5 rounded-full bg-status-warning/60" />
        <span className="h-2.5 w-2.5 rounded-full bg-status-success/60" />
      </div>
      {children}
    </div>
  );
}

/** Imagem real do sistema com fallback elegante quando o arquivo ainda não existe. */
function Shot({ src, alt, label, aspectClass = 'aspect-[16/10]' }: { src: string; alt: string; label: string; aspectClass?: string }) {
  const [ok, setOk] = useState(true);
  if (!ok) {
    return (
      <div className={cn('flex w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-soft-green to-bg text-center', aspectClass)}>
        <Sparkles className="h-8 w-8 text-accent" />
        <span className="px-6 font-display text-sm font-bold uppercase tracking-widest text-primary/70">{label}</span>
      </div>
    );
  }
  return (
    // aspectClass + object-cover reservam a altura ANTES do load: sem CLS e
    // sem precisar de ScrollTrigger.refresh() a cada imagem lazy.
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setOk(false)}
      className={cn('block w-full object-cover', aspectClass)}
    />
  );
}
