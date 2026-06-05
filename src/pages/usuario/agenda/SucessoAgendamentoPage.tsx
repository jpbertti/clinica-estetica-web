import { useLocation, useNavigate } from 'react-router-dom';
import { BadgeCheck, Check, Sparkles, X } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { COLOR_PRIMARY, COLOR_ACCENT, COLOR_BG } from '@/theme/tokens';

export default function SucessoAgendamentoPage() {
  const navigate = useNavigate();
  const isAdmin = useAuth((s) => s.isAdmin)();
  const navState = (useLocation().state as any) ?? {};
  const paid = Boolean(navState.paid);
  const sinal = Boolean(navState.sinal);

  const goHome = () => {
    if (isAdmin) navigate('/admin/agendamentos', { replace: true });
    else navigate('/agenda', { replace: true });
  };

  return (
    <div
      className="-mx-4 -mt-6 flex min-h-[calc(100vh-80px)] flex-col md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col">
        <header className="flex items-center gap-2 px-4 py-4 md:px-6 lg:px-8">
          <div className="w-9 shrink-0" />
          <h1
            className="flex-1 truncate text-center font-display text-xl font-bold md:text-2xl lg:text-3xl"
            style={{ color: COLOR_PRIMARY }}
          >
            Sucesso
          </h1>
          <button
            onClick={goHome}
            className="-mr-1.5 shrink-0 rounded-full p-1.5 transition hover:bg-black/5"
            aria-label="Fechar"
          >
            <X className="h-6 w-6" style={{ color: COLOR_PRIMARY }} />
          </button>
        </header>
        <div className="border-b border-[#E0E0E0]" />

        <div className="flex flex-1 flex-col items-center justify-center px-12 py-12 text-center">
          <div className="relative">
            <span
              className="absolute inset-0 animate-ping rounded-full opacity-30"
              style={{ backgroundColor: COLOR_ACCENT }}
            />
            <div
              className="relative flex h-20 w-20 items-center justify-center rounded-full shadow-lg md:h-24 md:w-24"
              style={{ backgroundColor: COLOR_PRIMARY, boxShadow: `0 12px 28px ${COLOR_PRIMARY}59` }}
            >
              <Check className="h-10 w-10 text-white md:h-12 md:w-12" strokeWidth={3} />
            </div>
            <Sparkles
              className="absolute -right-1 -top-1 h-6 w-6"
              style={{ color: COLOR_ACCENT }}
              fill={COLOR_ACCENT}
            />
          </div>
          <h2
            className="mt-8 font-display text-2xl font-bold md:text-3xl"
            style={{ color: COLOR_PRIMARY }}
          >
            {paid ? 'Pagamento Aprovado!' : sinal ? 'Sinal Pago!' : 'Agendamento Realizado!'}
          </h2>

          {(paid || sinal) && (
            <span
              className="mt-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-bold uppercase tracking-[0.5px]"
              style={{ backgroundColor: `${COLOR_PRIMARY}14`, color: COLOR_PRIMARY }}
            >
              <BadgeCheck className="h-4 w-4" />
              {paid ? 'Atendimento pago' : 'Sinal pago'}
            </span>
          )}

          <p
            className="mt-3 max-w-md text-base leading-relaxed"
            style={{ color: 'rgba(0,0,0,0.54)' }}
          >
            {paid
              ? 'Sua reserva está confirmada e o pagamento foi aprovado. Você receberá um lembrete em breve.'
              : sinal
                ? 'Sua reserva está confirmada e o sinal foi pago. O restante você acerta na clínica. Você receberá um lembrete em breve.'
                : 'Sua reserva foi confirmada com sucesso. Você receberá um lembrete em breve.'}
          </p>
        </div>

        <div className="px-6 py-6">
          <button
            onClick={goHome}
            className="w-full rounded-[15px] py-4 text-base font-bold text-white transition active:scale-[.99]"
            style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
          >
            {isAdmin ? 'Voltar para Agenda' : 'Voltar para o Início'}
          </button>
        </div>
      </div>
    </div>
  );
}
