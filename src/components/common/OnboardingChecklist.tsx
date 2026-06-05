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

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';

/** Marca de "dispensado" por clínica — não some pra sempre, só some quando completo. */
const dismissKey = (clinicaId: string) => `onboarding_dismissed_${clinicaId}`;

interface StepDef {
  key: keyof Pick<
    OnboardingStatus,
    'temServico' | 'temProfissional' | 'temHorario' | 'temPagamento' | 'temIdentidade'
  >;
  titulo: string;
  descricao: string;
  cta: string;
  to: string;
  Icon: typeof Sparkles;
}

const OPTIONAL_STEPS: StepDef[] = [
  {
    key: 'temPagamento',
    titulo: 'Ative o pagamento online',
    descricao: 'Receba Pix/cartão pelo app (e opção de sinal).',
    cta: 'Configurar pagamento',
    to: '/admin/configuracoes/pagamentos',
    Icon: CreditCard,
  },
  {
    key: 'temIdentidade',
    titulo: 'Personalize sua identidade',
    descricao: 'Adicione o logotipo e os dados da clínica.',
    cta: 'Adicionar logo',
    to: '/admin/configuracoes',
    Icon: Building2,
  },
];

const STEPS: StepDef[] = [
  {
    key: 'temServico',
    titulo: 'Cadastre seu primeiro serviço',
    descricao: 'Adicione os procedimentos que sua clínica oferece.',
    cta: 'Adicionar serviço',
    to: '/admin/servicos/novo',
    Icon: Sparkles,
  },
  {
    key: 'temProfissional',
    titulo: 'Cadastre um profissional',
    descricao: 'Quem realiza os atendimentos e aparece na agenda.',
    cta: 'Adicionar profissional',
    to: '/admin/profissionais/novo',
    Icon: UserCog,
  },
  {
    key: 'temHorario',
    titulo: 'Defina os horários de funcionamento',
    descricao: 'Os dias e horas em que a clínica aceita agendamentos.',
    cta: 'Configurar horários',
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
              Bem-vindo! Vamos configurar sua clínica
            </h2>
            <p className="text-sm text-white/80">
              Complete os passos abaixo para começar a receber agendamentos.
            </p>
          </div>
        </div>
        <button
          onClick={handleDismiss}
          className="rounded-full p-1.5 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          aria-label="Dispensar"
          title="Dispensar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Progresso */}
      <div className="bg-white px-5 pt-4">
        <div className="mb-1 flex items-center justify-between text-xs font-bold">
          <span style={{ color: COLOR_PRIMARY }}>
            {status.feitos} de {status.total} concluídos
          </span>
          <span style={{ color: COLOR_ACCENT }}>{pct}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-bg">
          <div
            className="h-full rounded-full transition-all duration-500"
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
          Opcional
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
  const Icon = step.Icon;
  return (
    <li className="flex items-center gap-3 py-3">
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
        style={
          done
            ? { backgroundColor: COLOR_PRIMARY, color: '#fff' }
            : { backgroundColor: `${COLOR_ACCENT}1A`, color: COLOR_ACCENT }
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
          {step.titulo}
        </p>
        {!done && <p className="text-xs text-ink-muted">{step.descricao}</p>}
      </div>
      {!done && (
        <button
          onClick={onGo}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-white shadow-card transition-opacity hover:opacity-90"
          style={{ backgroundColor: COLOR_PRIMARY }}
        >
          {step.cta}
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      )}
    </li>
  );
}
