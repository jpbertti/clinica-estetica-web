import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  CalendarPlus,
  Check,
  Clock,
  Sparkles,
  User,
} from 'lucide-react';
import type { AppointmentModel } from '@/types/models';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export default function ReagendamentoSucessoPage() {
  const navigate = useNavigate();
  const state = useLocation().state as {
    appointment?: AppointmentModel;
    newDateTime?: string;
  };
  const appointment = state?.appointment;
  const newDateTime = state?.newDateTime ? new Date(state.newDateTime) : new Date();

  const goHome = () => navigate('/agenda', { replace: true });

  const formatDate = (d: Date) =>
    `${d.getDate()} de ${MESES[d.getMonth()]}, ${d.getFullYear()}`;
  const formatTime = (d: Date) =>
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-2xl">
        <header className="relative flex items-center px-4 py-2">
          <button
            onClick={goHome}
            className="rounded-full p-1.5 transition hover:bg-black/5"
            aria-label="Voltar"
          >
            <ArrowLeft className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
          </button>
          <h1
            className="absolute left-1/2 -translate-x-1/2 text-sm font-bold tracking-[2px]"
            style={{ color: COLOR_PRIMARY }}
          >
            CONFIRMAÇÃO
          </h1>
        </header>

        <div className="px-6 py-6 md:py-10">
          <div className="flex justify-center">
            <div
              className="flex h-20 w-20 items-center justify-center rounded-full md:h-24 md:w-24"
              style={{ backgroundColor: COLOR_PRIMARY }}
            >
              <Check className="h-10 w-10 text-white md:h-12 md:w-12" />
            </div>
          </div>

          <h2
            className="mt-6 text-center font-display text-2xl font-bold leading-tight md:text-3xl"
            style={{ color: COLOR_PRIMARY }}
          >
            Reagendamento Realizado!
          </h2>
          <p
            className="mt-3 text-center text-sm leading-relaxed"
            style={{ color: `${COLOR_PRIMARY}99` }}
          >
            Sua solicitação de alteração foi processada com sucesso. Mal podemos esperar
            por esse novo momento!
          </p>

          <div className="my-8 border-t border-black/10" />

          {appointment && (
            <div
              className="overflow-hidden rounded-[28px] bg-white"
              style={{ boxShadow: '0 10px 20px rgba(0,0,0,0.05)' }}
            >
              {appointment.servicoImagem ? (
                <img
                  src={appointment.servicoImagem}
                  alt=""
                  className="h-[180px] w-full object-cover md:h-[220px]"
                />
              ) : (
                <div
                  className="flex h-[180px] w-full items-center justify-center md:h-[220px]"
                  style={{ backgroundColor: `${COLOR_PRIMARY}1A` }}
                >
                  <Sparkles className="h-12 w-12" style={{ color: COLOR_PRIMARY }} />
                </div>
              )}
              <div className="p-6">
                <div className="flex items-center justify-between">
                  <span
                    className="text-[10px] font-bold uppercase tracking-[1px]"
                    style={{ color: COLOR_ACCENT }}
                  >
                    Novo Horário
                  </span>
                  <span
                    className="rounded-full px-3 py-1 text-[10px] font-bold"
                    style={{ backgroundColor: '#F0F4F2', color: COLOR_PRIMARY }}
                  >
                    CONFIRMADO
                  </span>
                </div>
                <div className="my-3 border-t border-black/10" />
                <h3
                  className="font-display text-xl font-bold"
                  style={{ color: COLOR_PRIMARY }}
                >
                  {appointment.servicoNome ?? 'Serviço'}
                </h3>
                <div className="mt-5 space-y-3">
                  <InfoRow
                    icon={<CalendarDays className="h-4 w-4" />}
                    text={formatDate(newDateTime)}
                  />
                  <InfoRow
                    icon={<Clock className="h-4 w-4" />}
                    text={formatTime(newDateTime)}
                  />
                  <InfoRow
                    icon={<User className="h-4 w-4" />}
                    text={appointment.profissionalNome ?? 'Profissional'}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="mt-12 space-y-3">
            <button
              onClick={goHome}
              className="w-full rounded-[15px] py-4 text-sm font-bold uppercase tracking-[1px] text-white"
              style={{ backgroundColor: COLOR_PRIMARY }}
            >
              Voltar para o Início
            </button>
            <button
              onClick={() => {
                if (appointment) {
                  const start = newDateTime;
                  const end = new Date(
                    start.getTime() + (appointment.servicoDuracao ?? 60) * 60000
                  );
                  const fmt = (d: Date) =>
                    d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
                  const title = encodeURIComponent(appointment.servicoNome ?? 'Agendamento');
                  const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${fmt(start)}/${fmt(end)}`;
                  window.open(url, '_blank');
                }
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-[15px] py-4 text-sm font-bold uppercase tracking-[1px] text-white"
              style={{ backgroundColor: COLOR_ACCENT }}
            >
              <CalendarPlus className="h-5 w-5" />
              Adicionar ao Google Agenda
            </button>
          </div>
        </div>

        <div className="h-10" />
      </div>
    </div>
  );
}

function InfoRow({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span style={{ color: `${COLOR_PRIMARY}66` }}>{icon}</span>
      <span className="text-sm font-medium" style={{ color: `${COLOR_PRIMARY}B3` }}>
        {text}
      </span>
    </div>
  );
}
