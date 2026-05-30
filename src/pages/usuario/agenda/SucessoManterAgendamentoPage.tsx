import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Sparkles } from 'lucide-react';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_BG = '#F6F4EF';

export default function SucessoManterAgendamentoPage() {
  const navigate = useNavigate();
  const goHome = () => navigate('/agenda', { replace: true });

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-2xl">
        <header className="relative flex items-center px-4 py-2 md:px-6">
          <button
            onClick={goHome}
            className="rounded-full p-1.5 transition hover:bg-black/5"
            aria-label="Voltar"
          >
            <ArrowLeft className="h-6 w-6" style={{ color: COLOR_PRIMARY }} />
          </button>
          <h1
            className="absolute left-1/2 -translate-x-1/2 font-display text-lg font-bold md:text-xl"
            style={{ color: COLOR_PRIMARY }}
          >
            Confirmação
          </h1>
        </header>
        <div className="border-b" style={{ borderColor: `${COLOR_PRIMARY}0D` }} />

        <div className="flex flex-col items-center px-6 py-10 text-center md:py-14">
          <div
            className="flex h-[70px] w-[70px] items-center justify-center rounded-full"
            style={{
              backgroundColor: COLOR_PRIMARY,
              boxShadow: `0 8px 15px ${COLOR_PRIMARY}33`,
            }}
          >
            <Check className="h-9 w-9 text-white" />
          </div>
          <h2
            className="mt-8 font-display text-3xl font-bold leading-tight md:text-[32px]"
            style={{ color: COLOR_PRIMARY }}
          >
            Agendamento
            <br />
            Mantido!
          </h2>
          <p
            className="mt-6 max-w-md text-sm leading-relaxed"
            style={{ color: `${COLOR_PRIMARY}B3` }}
          >
            Seu horário continua reservado com carinho. Estamos ansiosos pelo seu momento
            de cuidado.
          </p>

          <div className="relative mt-10 w-full overflow-hidden rounded-[24px]">
            <img
              src="https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?ixlib=rb-1.2.1&auto=format&fit=crop&w=800&q=80"
              alt=""
              className="h-[240px] w-full object-cover md:h-[300px]"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <div
              className="absolute bottom-4 left-4 flex items-center gap-1.5 rounded-full px-3 py-1.5"
              style={{ backgroundColor: 'rgba(255,255,255,0.9)' }}
            >
              <Sparkles className="h-3.5 w-3.5" style={{ color: COLOR_PRIMARY }} />
              <span
                className="text-[10px] font-bold uppercase tracking-[0.5px]"
                style={{ color: COLOR_PRIMARY }}
              >
                Premium Care
              </span>
            </div>
          </div>

          <button
            onClick={goHome}
            className="mt-12 w-full rounded-[15px] py-4 text-base font-bold text-white"
            style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
          >
            Voltar para Início
          </button>

          <p
            className="mt-6 text-[13px] font-medium"
            style={{ color: `${COLOR_PRIMARY}80` }}
          >
            Precisa de ajuda? Fale conosco
          </p>
        </div>

        <div className="h-10" />
      </div>
    </div>
  );
}
