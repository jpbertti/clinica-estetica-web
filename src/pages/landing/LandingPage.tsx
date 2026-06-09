import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BarChart3,
  Bell,
  CalendarDays,
  CalendarX2,
  Camera,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  CreditCard,
  Download,
  Menu,
  MessageCircle,
  Package,
  Quote,
  Smartphone,
  Sparkles,
  Star,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import type { PlanoModel } from '@/types/models';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { useSmoothScroll } from '@/lib/useSmoothScroll';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';

/** Número de WhatsApp de vendas/suporte (formato internacional, só dígitos). TODO: trocar pelo número real. */
const VELLORA_WHATSAPP = '5511999999999';
/** Desconto do plano anual (visual). Cobrança real depende do gateway (P0.1). */
const ANNUAL_DISCOUNT = 0.2;

const ID_SECTIONS = ['recursos', 'como-funciona', 'planos', 'faq'] as const;

export default function LandingPage() {
  useSmoothScroll();
  useEffect(() => {
    document.title = 'Vellora — Sistema para clínicas de estética';
  }, []);

  return (
    <div className="min-h-screen scroll-smooth bg-bg text-ink">
      <Header />
      <main>
        <Hero />
        <Benefits />
        <Features />
        <HowItWorks />
        <Showcases />
        <MobilePwa />
        <Testimonials />
        <ClientSection />
        <Plans />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
      <FloatingControls />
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
        @media (prefers-reduced-motion: reduce) { .lp-ring::before { animation: none; } }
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
          <img
            src="/vellora_escrito.png"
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
  const [mounted, setMounted] = useState(prefersReducedMotion());
  useEffect(() => {
    const id = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(id);
  }, []);
  const enter = (delayClass: string) =>
    cn(
      'transition-all duration-700 ease-out motion-reduce:transition-none',
      mounted ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0',
      delayClass
    );

  return (
    <section className="relative flex min-h-screen items-center overflow-hidden pt-20">
      {/* Imagem de fundo do hero + overlay creme (mais leve à direita p/ a imagem aparecer) */}
      <div
        aria-hidden
        className="absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: "url('/landing/hero.png')" }}
      />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-bg via-bg/70 to-bg/5" />

      <div className="relative z-10 mx-auto w-full max-w-6xl px-4 py-12 md:px-6">
        <div className="max-w-2xl">
          <span className={cn('inline-flex items-center gap-2 rounded-full border border-accent/30 bg-soft-gold px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-accent', enter('delay-0'))}>
            <Sparkles className="h-3.5 w-3.5" /> {t('lp.hero.badge')}
          </span>
          <h1 className={cn('lp-text-shadow mt-6 font-display text-4xl font-bold leading-tight text-primary md:text-6xl', enter('delay-100'))}>
            {t('lp.hero.title')}
          </h1>
          <p className={cn('lp-text-shadow mt-5 text-lg text-ink-muted', enter('delay-200'))}>{t('lp.hero.subtitle')}</p>

          <div className={cn('mt-8 flex flex-col gap-3 sm:flex-row', enter('delay-300'))}>
            <Link
              to="/cadastro-clinica"
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-7 py-3.5 text-base font-bold text-white shadow-elev transition hover:opacity-90 sm:w-auto"
            >
              {t('lp.hero.ctaPrimary')} <ArrowRight className="h-5 w-5" />
            </Link>
          </div>
          <p className={cn('mt-4 text-sm text-ink-muted', enter('delay-500'))}>{t('lp.hero.note')}</p>
        </div>
      </div>
    </section>
  );
}

/* ============================ Features ============================ */

function Features() {
  const t = useT();
  const feats = [
    { icon: CalendarDays, k: 'agenda' },
    { icon: MessageCircle, k: 'whatsapp' },
    { icon: ClipboardList, k: 'prontuario' },
    { icon: Camera, k: 'fotos' },
    { icon: Wallet, k: 'caixa' },
    { icon: BarChart3, k: 'relatorios' },
    { icon: CreditCard, k: 'pagamento' },
    { icon: Package, k: 'pacotes' },
  ];
  return (
    <section id="recursos" className="mx-auto mt-24 max-w-6xl scroll-mt-24 px-4 md:px-6">
      <SectionHeading tag={t('lp.feat.tag')} title={t('lp.feat.title')} subtitle={t('lp.feat.subtitle')} />
      <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {feats.map((f, i) => {
          const Icon = f.icon;
          return (
            <Reveal
              key={f.k}
              delay={(i % 4) * 80}
              className="rounded-2xl border border-divider bg-white p-5 shadow-card hover:shadow-elev"
            >
              <span className="inline-flex rounded-xl bg-soft-green p-3 text-primary">
                <Icon className="h-6 w-6" />
              </span>
              <h3 className="mt-4 font-display text-lg font-bold text-primary">{t(`lp.feat.${f.k}.t`)}</h3>
              <p className="mt-1 text-sm text-ink-muted">{t(`lp.feat.${f.k}.d`)}</p>
            </Reveal>
          );
        })}
      </div>
    </section>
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
    </section>
  );
}

/* ============================ Showcases ============================ */

function Showcases() {
  const t = useT();
  const rows = [
    { k: 'agenda', src: '/landing/agenda.png' },
    { k: 'whatsapp', src: '/landing/whatsapp.png' },
    { k: 'financeiro', src: '/landing/financeiro.png' },
    { k: 'prontuario', src: '/landing/prontuario.png' },
    { k: 'fotos', src: '/landing/fotos.png' },
  ];
  return (
    <section className="mx-auto mt-24 max-w-6xl px-4 md:px-6">
      <div className="space-y-20">
        {rows.map((r, i) => (
          <Reveal key={r.k} className="grid items-center gap-8 md:grid-cols-2 md:gap-12">
            <div className={cn('order-2', i % 2 === 1 ? 'md:order-2' : 'md:order-1')}>
              <BrowserFrame>
                <Shot src={r.src} alt={t(`lp.show.${r.k}.t`)} label={t(`lp.show.${r.k}.t`)} />
              </BrowserFrame>
            </div>
            <div className={cn('order-1', i % 2 === 1 ? 'md:order-1' : 'md:order-2')}>
              <span className="text-xs font-bold uppercase tracking-widest text-accent">
                {t(`lp.show.${r.k}.tag`)}
              </span>
              <h3 className="mt-2 font-display text-2xl font-bold text-primary md:text-3xl">
                {t(`lp.show.${r.k}.t`)}
              </h3>
              <p className="mt-3 text-ink-muted">{t(`lp.show.${r.k}.d`)}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ============================ B2C section ============================ */

function ClientSection() {
  const t = useT();
  const benefits = ['b1', 'b2', 'b3', 'b4'];
  return (
    <section className="mt-24 bg-primary py-20 text-white">
      <div className="mx-auto max-w-6xl px-4 md:px-6">
        <div className="grid items-center gap-10 md:grid-cols-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-accent">{t('lp.client.tag')}</span>
            <h2 className="mt-2 font-display text-3xl font-bold text-white md:text-4xl">{t('lp.client.title')}</h2>
            <p className="mt-3 text-white/80">{t('lp.client.subtitle')}</p>
            <Link
              to="/clinicas"
              className="mt-7 inline-flex items-center gap-2 rounded-full bg-accent px-7 py-3.5 text-base font-bold text-white shadow-elev transition hover:opacity-90"
            >
              {t('lp.client.cta')} <ArrowRight className="h-5 w-5" />
            </Link>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {benefits.map((b) => (
              <li key={b} className="flex items-start gap-3 rounded-2xl bg-white/10 p-4">
                <Check className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
                <span className="text-sm text-white/90">{t(`lp.client.${b}`)}</span>
              </li>
            ))}
          </ul>
        </div>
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

  const cycles: { key: Cycle; label: string; badge?: string }[] = [
    { key: 'mensal', label: t('lp.plans.monthly') },
    { key: 'semestral', label: t('lp.plans.semestral') },
    { key: 'anual', label: t('lp.plans.annual'), badge: t('lp.plans.annualBadge') },
  ];

  return (
    <section id="planos" className="mx-auto mt-24 max-w-6xl scroll-mt-24 px-4 md:px-6">
      <SectionHeading tag={t('lp.plans.tag')} title={t('lp.plans.title')} subtitle={t('lp.plans.subtitle')} />

      {/* Toggle mensal / semestral / anual */}
      <div className="mt-8 flex items-center justify-center">
        <div className="inline-flex items-center gap-1 rounded-full border border-divider bg-white p-1">
          {cycles.map((c) => {
            const on = cycle === c.key;
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => setCycle(c.key)}
                className={cn(
                  'inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-bold transition',
                  on ? 'bg-primary text-white' : 'text-ink-muted hover:text-primary'
                )}
              >
                {c.label}
                {c.badge && (
                  <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-bold', on ? 'bg-white/20 text-white' : 'bg-soft-gold text-accent')}>
                    {c.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-80 animate-pulse rounded-2xl border border-divider bg-white" />
          ))}
        </div>
      ) : planos.length === 0 ? (
        <p className="mt-10 text-center text-ink-muted">{t('lp.plans.empty')}</p>
      ) : (
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {planos.map((p, i) => (
            <Reveal key={p.id} delay={i * 100} className="h-full">
              <PlanCard
                plano={p}
                cycle={cycle}
                selected={selectedId === p.id}
                onSelect={() => setSelectedId(p.id)}
              />
            </Reveal>
          ))}
        </div>
      )}
      <p className="mt-6 text-center text-xs text-ink-muted">{t('lp.plans.footnote')}</p>
    </section>
  );
}

function PlanCard({
  plano,
  cycle,
  selected,
  onSelect,
}: {
  plano: PlanoModel;
  cycle: Cycle;
  selected: boolean;
  onSelect: () => void;
}) {
  const t = useT();
  const full = plano.precoOriginal ?? plano.precoMensal; // mensal = valor cheio
  const promo = plano.precoMensal; // semestral = valor promocional
  const price = cycle === 'mensal' ? full : cycle === 'semestral' ? promo : promo * (1 - ANNUAL_DISCOUNT);
  const showStruck = cycle !== 'mensal' && full > price;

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
        'relative flex h-full cursor-pointer flex-col rounded-2xl border bg-white p-6 shadow-card transition',
        selected ? 'border-primary ring-2 ring-primary' : 'border-divider hover:border-primary/40'
      )}
    >
      {selected && (
        <span className="absolute -top-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-white">
          <Check className="h-3 w-3" /> {t('lp.plans.cta')}
        </span>
      )}
      <h3 className="font-display text-xl font-bold text-primary">{plano.nome}</h3>
      {plano.descricao && <p className="mt-1 text-sm text-ink-muted">{plano.descricao}</p>}

      <div className="mt-5">
        {showStruck && (
          <div className="mb-1 flex items-center gap-2">
            <span className="text-sm font-semibold text-ink-muted line-through">{currency(full)}</span>
            <span className="rounded-full bg-soft-gold px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">
              {t('lp.plans.promo')}
            </span>
          </div>
        )}
        <p>
          <span className="font-display text-4xl font-bold text-primary">{currency(price)}</span>
          <span className="ml-1 text-sm text-ink-muted">{t('lp.plans.perMonth')}</span>
        </p>
        {cycle === 'semestral' && (
          <p className="mt-1 text-xs text-ink-muted">{t('lp.plans.billedSemiannually')} {currency(price * 6)}</p>
        )}
        {cycle === 'anual' && (
          <p className="mt-1 text-xs text-ink-muted">{t('lp.plans.billedAnnually')} {currency(price * 12)}</p>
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
          selected ? 'bg-primary text-white hover:opacity-90' : 'border border-primary/20 text-primary hover:bg-primary/5'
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
  const ids = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'];
  const [open, setOpen] = useState<string | null>('q1');
  return (
    <section id="faq" className="mx-auto mt-24 max-w-3xl scroll-mt-24 px-4 md:px-6">
      <SectionHeading tag={t('lp.faq.tag')} title={t('lp.faq.title')} subtitle={t('lp.faq.subtitle')} />
      <div className="mt-8 space-y-3">
        {ids.map((id) => {
          const isOpen = open === id;
          return (
            <div key={id} className="overflow-hidden rounded-2xl border border-divider bg-white">
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : id)}
                className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
                aria-expanded={isOpen}
              >
                <span className="font-semibold text-primary">{t(`lp.faq.${id}.q`)}</span>
                <ChevronDown className={cn('h-5 w-5 shrink-0 text-accent transition-transform', isOpen && 'rotate-180')} />
              </button>
              {isOpen && <p className="px-5 pb-5 text-sm text-ink-muted">{t(`lp.faq.${id}.a`)}</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ============================ Final CTA ============================ */

function FinalCta() {
  const t = useT();
  return (
    <section className="mx-auto mt-24 max-w-6xl px-4 md:px-6">
      <div className="overflow-hidden rounded-3xl border border-accent/30 bg-soft-gold px-6 py-14 text-center md:px-12">
        <span className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-primary shadow-card">
          <Sparkles className="h-3.5 w-3.5 text-accent" /> {t('lp.trial.badge')}
        </span>
        <h2 className="mt-4 font-display text-3xl font-bold text-primary md:text-4xl">{t('lp.final.title')}</h2>
        <p className="mx-auto mt-3 max-w-2xl text-ink-muted">{t('lp.final.subtitle')}</p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            to="/cadastro-clinica"
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-7 py-3.5 text-base font-bold text-white shadow-elev transition hover:opacity-90 sm:w-auto"
          >
            {t('lp.final.ctaPrimary')} <ArrowRight className="h-5 w-5" />
          </Link>
          <Link
            to="/clinicas"
            className="inline-flex w-full items-center justify-center rounded-full border border-primary/20 bg-white px-7 py-3.5 text-base font-bold text-primary transition hover:bg-white/60 sm:w-auto"
          >
            {t('lp.final.ctaSecondary')}
          </Link>
        </div>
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
    <section className="mx-auto mt-24 max-w-6xl px-4 md:px-6">
      <SectionHeading tag={t('lp.ben.tag')} title={t('lp.ben.title')} subtitle={t('lp.ben.subtitle')} />
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {items.map((it, i) => {
          const Icon = it.icon;
          return (
            <Reveal key={it.k} delay={i * 100} className="rounded-2xl border border-divider bg-white p-7 shadow-card">
              <div className="flex items-center gap-3">
                <span className="inline-flex shrink-0 rounded-2xl bg-soft-green p-3 text-primary">
                  <Icon className="h-7 w-7" />
                </span>
                <h3 className="font-display text-xl font-bold text-primary">{t(`lp.ben.${it.k}.t`)}</h3>
              </div>
              <p className="mt-3 text-sm text-ink-muted">{t(`lp.ben.${it.k}.d`)}</p>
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
  const items = [
    { icon: Download, k: 'b1' },
    { icon: Bell, k: 'b2' },
    { icon: Smartphone, k: 'b3' },
  ];
  return (
    <section className="mt-24 bg-soft-green/40 py-20">
      <div className="mx-auto max-w-6xl px-4 md:px-6">
        <div className="grid items-center gap-10 md:grid-cols-2">
          <Reveal className="order-2 flex justify-center md:order-1">
            <PhoneFrame>
              <Shot src="/landing/mobile.png" alt={t('lp.pwa.title')} label={t('lp.pwa.title')} aspectClass="aspect-[9/19]" />
            </PhoneFrame>
          </Reveal>
          <Reveal className="order-1 md:order-2">
            <span className="text-xs font-bold uppercase tracking-widest text-accent">{t('lp.pwa.tag')}</span>
            <h2 className="mt-2 font-display text-3xl font-bold text-primary md:text-4xl">{t('lp.pwa.title')}</h2>
            <p className="mt-3 text-ink-muted">{t('lp.pwa.subtitle')}</p>
            <ul className="mt-6 space-y-3">
              {items.map((it) => {
                const Icon = it.icon;
                return (
                  <li key={it.k} className="flex items-start gap-3">
                    <span className="rounded-lg bg-white p-2 text-primary shadow-card"><Icon className="h-5 w-5" /></span>
                    <span className="text-sm text-ink">{t(`lp.pwa.${it.k}`)}</span>
                  </li>
                );
              })}
            </ul>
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

/* ============================ Testimonials ============================ */

function Testimonials() {
  const t = useT();
  const ids = ['t1', 't2', 't3'];
  return (
    <section className="mx-auto mt-24 max-w-6xl px-4 md:px-6">
      <SectionHeading tag={t('lp.tst.tag')} title={t('lp.tst.title')} subtitle={t('lp.tst.subtitle')} />
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {ids.map((id, i) => (
          <Reveal key={id} delay={i * 100} className="flex h-full flex-col rounded-2xl border border-divider bg-white p-6 shadow-card">
            <Quote className="h-7 w-7 text-accent/40" />
            <div className="mt-2 flex gap-0.5 text-accent">
              {Array.from({ length: 5 }).map((_, s) => (
                <Star key={s} className="h-4 w-4 fill-current" />
              ))}
            </div>
            <p className="mt-3 flex-1 text-sm text-ink">“{t(`lp.tst.${id}.quote`)}”</p>
            <div className="mt-4 flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-soft-green font-display font-bold text-primary">
                {t(`lp.tst.${id}.name`).charAt(0)}
              </span>
              <div>
                <p className="text-sm font-bold text-primary">{t(`lp.tst.${id}.name`)}</p>
                <p className="text-xs text-ink-muted">{t(`lp.tst.${id}.role`)}</p>
              </div>
            </div>
          </Reveal>
        ))}
      </div>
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
        <i className="fa-brands fa-whatsapp text-[30px] leading-none" aria-hidden="true" />
      </a>
    </div>
  );
}

/* ============================ Footer ============================ */

function Footer() {
  const t = useT();
  return (
    <footer className="mt-24 border-t border-divider bg-white">
      <div className="mx-auto max-w-6xl px-4 py-12 md:px-6">
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="max-w-sm">
            <img src="/vellora_escrito.png" alt="Vellora" className="h-8 w-auto" />
            <p className="mt-3 text-sm text-ink-muted">{t('lp.footer.tagline')}</p>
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
        <p className="mt-10 border-t border-divider pt-6 text-center text-xs text-ink-muted">
          {t('lp.footer.rights')}
        </p>
      </div>
    </footer>
  );
}

function FooterCol({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-3 text-[11px] font-bold uppercase tracking-widest text-primary">{title}</p>
      <ul className="space-y-2">{children}</ul>
    </div>
  );
}
function FooterA({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <li>
      <a href={href} className="text-sm text-ink-muted transition hover:text-primary">{children}</a>
    </li>
  );
}
function FooterLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <li>
      <Link to={to} className="text-sm text-ink-muted transition hover:text-primary">{children}</Link>
    </li>
  );
}

/* ============================ Shared ============================ */

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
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
  const [shown, setShown] = useState(prefersReducedMotion());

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
        'transition-all duration-700 ease-out motion-reduce:transition-none',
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
      <span className="text-xs font-bold uppercase tracking-widest text-accent">{tag}</span>
      <h2 className="mt-2 font-display text-3xl font-bold text-primary md:text-4xl">{title}</h2>
      <p className="mt-3 text-ink-muted">{subtitle}</p>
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
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setOk(false)}
      className="block w-full"
    />
  );
}
