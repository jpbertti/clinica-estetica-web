import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Check,
  Clock,
  CreditCard,
  PartyPopper,
  Sparkles,
  UserCog,
  X,
} from 'lucide-react';
import { onboardingRepo, type OnboardingStatus } from '@/repositories/onboarding';
import { track } from '@/lib/analytics';
import { useT } from '@/i18n';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_ACCENT_INK = '#8A6A3B'; // dourado para texto

/** Marca de "dispensado" por clínica — não some pra sempre, só some quando completo. */
const dismissKey = (clinicaId: string) => `onboarding_dismissed_${clinicaId}`;

interface StepDef {
  key: keyof Pick<
    OnboardingStatus,
    'temServico' | 'temProfissional' | 'temHorario' | 'temPagamento' | 'temIdentidade'
  >;
  tituloKey: string;
  descricaoKey: string;
  ctaKey: string;
  to: string;
  Icon: typeof Sparkles;
}

const OPTIONAL_STEPS: StepDef[] = [
  {
    key: 'temPagamento',
    tituloKey: 'onb.pay.title',
    descricaoKey: 'onb.pay.desc',
    ctaKey: 'onb.pay.cta',
    to: '/admin/configuracoes/pagamentos',
    Icon: CreditCard,
  },
  {
    key: 'temIdentidade',
    tituloKey: 'onb.identity.title',
    descricaoKey: 'onb.identity.desc',
    ctaKey: 'onb.identity.cta',
    to: '/admin/configuracoes',
    Icon: Building2,
  },
];

const STEPS: StepDef[] = [
  {
    key: 'temServico',
    tituloKey: 'onb.service.title',
    descricaoKey: 'onb.service.desc',
    ctaKey: 'onb.service.cta',
    to: '/admin/servicos/novo',
    Icon: Sparkles,
  },
  {
    key: 'temProfissional',
    tituloKey: 'onb.prof.title',
    descricaoKey: 'onb.prof.desc',
    ctaKey: 'onb.prof.cta',
    to: '/admin/profissionais/novo',
    Icon: UserCog,
  },
  {
    key: 'temHorario',
    tituloKey: 'onb.hours.title',
    descricaoKey: 'onb.hours.desc',
    ctaKey: 'onb.hours.cta',
    to: '/admin/horarios',
    Icon: Clock,
  },
];

/**
 * Card de onboarding guiado no Dashboard. Mostra um checklist dos passos
 * essenciais de configuração e some quando todos estão concluídos (ou se o
 * usuário dispensar). Detecta o progresso real consultando o banco.
 */
export function OnboardingChecklist({ clinicaId }: { clinicaId: string }) {
  const navigate = useNavigate();
  const t = useT();
  const [status, setStatus] = useState<OnboardingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    onboardingRepo
      .getStatus(clinicaId)
      .then((s) => {
        if (cancel) return;
        setStatus(s);
        // Se completou, limpa a marca de dispensado (não precisa mais).
        try {
          if (s.completo) window.localStorage.removeItem(dismissKey(clinicaId));
          setDismissed(window.localStorage.getItem(dismissKey(clinicaId)) === '1');
        } catch {
          /* ignore */
        }
      })
      .catch(() => {
        if (!cancel) setStatus(null);
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [clinicaId]);

  // Não renderiza: carregando, sem dados, tudo pronto, ou dispensado.
  if (loading || !status || status.completo || dismissed) return null;

  const pct = Math.round((status.feitos / status.total) * 100);

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(dismissKey(clinicaId), '1');
    } catch {
      /* ignore */
    }
    setDismissed(true);
    track('onboarding_dispensado', { feitos: status.feitos, total: status.total });
  };

  const go = (step: StepDef) => {
    track('onboarding_passo_click', { passo: step.key });
    navigate(step.to);
  };

  return (
    <div className="mb-6 overflow-hidden rounded-2xl border shadow-card" style={{ borderColor: `${COLOR_ACCENT}55` }}>
      {/* Cabeçalho */}
      <div
        className="flex items-start justify-between gap-3 px-5 py-4"
        style={{ background: `linear-gradient(135deg, ${COLOR_PRIMARY}, ${COLOR_PRIMARY}E6)` }}
      >
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white">
            <PartyPopper className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              {t('onb.welcome')}
            </h2>
            <p className="text-sm text-white/80">
              {t('onb.welcomeSub')}
            </p>
          </div>
        </div>
        <button
          onClick={handleDismiss}
          className="rounded-full p-1.5 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          aria-label={t('onb.dismiss')}
          title={t('onb.dismiss')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Progresso */}
      <div className="bg-white px-5 pt-4">
        <div className="mb-1 flex items-center justify-between text-xs font-bold">
          <span style={{ color: COLOR_PRIMARY }}>
            {status.feitos} {t('onb.of')} {status.total} {t('onb.completed')}
          </span>
          <span className="num" style={{ color: COLOR_ACCENT_INK }}>{pct}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-bg">
          <div
            className="h-full rounded-full transition-all duration-slow"
            style={{ width: `${pct}%`, backgroundColor: COLOR_ACCENT }}
          />
        </div>
      </div>

      {/* Passos essenciais */}
      <ul className="divide-y divide-divider bg-white px-5 pb-1">
        {STEPS.map((step) => (
          <StepRow key={step.key} step={step} done={!!status[step.key]} onGo={() => go(step)} />
        ))}
      </ul>

      {/* Passos opcionais (não contam no progresso) */}
      <div className="bg-white px-5 pb-2">
        <p className="mt-1 mb-1 text-[10px] font-bold uppercase tracking-widest text-ink-muted">
          {t('onb.optional')}
        </p>
        <ul className="divide-y divide-divider">
          {OPTIONAL_STEPS.map((step) => (
            <StepRow key={step.key} step={step} done={!!status[step.key]} onGo={() => go(step)} />
          ))}
        </ul>
      </div>
    </div>
  );
}

function StepRow({ step, done, onGo }: { step: StepDef; done: boolean; onGo: () => void }) {
  const t = useT();
  const Icon = step.Icon;
  return (
    <li className="flex items-center gap-3 py-3">
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
        style={
          done
            ? { backgroundColor: COLOR_PRIMARY, color: '#fff' }
            : { backgroundColor: `${COLOR_ACCENT}1A`, color: COLOR_ACCENT_INK }
        }
      >
        {done ? <Check className="h-5 w-5" /> : <Icon className="h-4 w-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className="font-semibold"
          style={{
            color: done ? `${COLOR_PRIMARY}99` : COLOR_PRIMARY,
            textDecoration: done ? 'line-through' : 'none',
          }}
        >
          {t(step.tituloKey)}
        </p>
        {!done && <p className="text-xs text-ink-muted">{t(step.descricaoKey)}</p>}
      </div>
      {!done && (
        <button
          onClick={onGo}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-white shadow-card transition-opacity hover:opacity-90"
          style={{ backgroundColor: COLOR_PRIMARY }}
        >
          {t(step.ctaKey)}
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      )}
    </li>
  );
}
