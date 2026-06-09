import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Building2, ChevronRight, CreditCard } from 'lucide-react';
import { useClinicSelection } from '@/stores/clinicSelection';
import { useAuth } from '@/stores/auth';
import { perfilRepo } from '@/repositories/perfil';
import { CpfModal } from '@/components/dialogs/CpfModal';
import { COLOR_PRIMARY, COLOR_ACCENT, COLOR_BG } from '@/theme/tokens';
import { BackButton } from '@/components/common/BackButton';
import { useT } from '@/i18n';

/**
 * Tela exibida logo após o agendamento ser criado: o cliente escolhe entre
 * pagar na clínica (vai direto ao sucesso) ou pagar online (vai ao checkout).
 */
export default function OpcoesPagamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const stateData = (useLocation().state as any) ?? {};
  const data = stateData.bookingData;
  const appointmentId = stateData.appointmentId as string | undefined;
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  const userId = useAuth((s) => s.userId);
  const [showCpf, setShowCpf] = useState(false);

  const serviceName = data?.serviceName ?? t('common.procedimento');
  const servicePrice = data?.price ?? t('common.aConsultar');

  const pagarNaClinica = () => {
    navigate(`${prefix}/sucesso-agendamento`, { replace: true, state: { paid: false } });
  };

  const irParaCheckout = () => {
    navigate(`${prefix}/checkout`, {
      state: {
        bookingData: data,
        appointmentId,
        clinicaId: stateData.clinicaId,
        payCfg: stateData.payCfg,
      },
    });
  };

  // Pagamento online exige CPF (gateway). Coleta uma única vez se não houver.
  const pagarOnline = async () => {
    if (!userId) return irParaCheckout();
    try {
      const cpf = await perfilRepo.getCpf(userId);
      if (cpf) irParaCheckout();
      else setShowCpf(true);
    } catch {
      setShowCpf(true);
    }
  };

  return (
    <div
      className="-mx-4 -mt-6 flex min-h-[calc(100vh-7rem)] flex-col md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-6xl">
        {/* Header */}
        <header className="flex items-center gap-2 px-4 py-4 md:px-6 lg:px-8">
          <BackButton className="-ml-1.5" />
          <h1
            className="flex-1 truncate text-center font-display text-xl font-bold md:text-2xl lg:text-3xl"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('opt.header')}
          </h1>
          <div className="w-9 shrink-0" />
        </header>
        <div className="mx-4 border-b md:mx-6 lg:mx-8" style={{ borderColor: `${COLOR_ACCENT}33` }} />

        <div className="px-4 py-6 md:px-6 lg:px-8">
          {/* Resumo */}
          <div className="rounded-[20px] bg-white p-5" style={{ boxShadow: '0 10px 20px rgba(0,0,0,0.05)' }}>
            <p className="text-center text-sm font-semibold" style={{ color: `${COLOR_PRIMARY}CC` }}>
              {t('opt.confirmedFor')}
            </p>
            <p className="mt-1 text-center font-display text-lg font-bold uppercase" style={{ color: COLOR_PRIMARY }}>
              {serviceName}
            </p>
            <div className="mt-4 flex items-center justify-between border-t pt-4" style={{ borderColor: '#F0F0F0' }}>
              <span className="text-sm font-bold uppercase" style={{ color: COLOR_ACCENT }}>
                {t('opt.total')}
              </span>
              <span className="font-display text-2xl font-bold" style={{ color: COLOR_PRIMARY }}>
                {servicePrice}
              </span>
            </div>
          </div>

          <p className="mt-6 text-center text-sm font-semibold" style={{ color: 'rgba(0,0,0,0.55)' }}>
            {t('opt.howPay')}
          </p>

          {/* Opções */}
          <div className="mt-4 space-y-3">
            <button
              onClick={pagarOnline}
              className="flex w-full items-center gap-4 rounded-[18px] bg-white p-5 text-left transition active:scale-[.99]"
              style={{ boxShadow: '0 8px 18px rgba(0,0,0,0.05)', border: `2px solid ${COLOR_PRIMARY}` }}
            >
              <span
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px]"
                style={{ backgroundColor: `${COLOR_PRIMARY}14`, color: COLOR_PRIMARY }}
              >
                <CreditCard className="h-6 w-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-base font-bold" style={{ color: COLOR_PRIMARY }}>
                  {t('opt.payOnlineTitle')}
                </span>
                <span className="block text-[13px]" style={{ color: 'rgba(0,0,0,0.55)' }}>
                  {t('opt.payOnlineSub')}
                </span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0" style={{ color: COLOR_ACCENT }} />
            </button>

            <button
              onClick={pagarNaClinica}
              className="flex w-full items-center gap-4 rounded-[18px] bg-white p-5 text-left transition active:scale-[.99]"
              style={{ boxShadow: '0 8px 18px rgba(0,0,0,0.05)', border: '1px solid #E0E0E0' }}
            >
              <span
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px]"
                style={{ backgroundColor: `${COLOR_ACCENT}1A`, color: COLOR_ACCENT }}
              >
                <Building2 className="h-6 w-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-base font-bold" style={{ color: COLOR_PRIMARY }}>
                  {t('opt.payClinicTitle')}
                </span>
                <span className="block text-[13px]" style={{ color: 'rgba(0,0,0,0.55)' }}>
                  {t('opt.payClinicSub')}
                </span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0" style={{ color: COLOR_ACCENT }} />
            </button>
          </div>

          <p className="mt-8 text-center text-[12px] leading-relaxed" style={{ color: 'rgba(0,0,0,0.45)' }}>
            {t('opt.note')}
          </p>
        </div>
      </div>

      {showCpf && userId && (
        <CpfModal
          userId={userId}
          onDone={() => {
            setShowCpf(false);
            irParaCheckout();
          }}
          onClose={() => setShowCpf(false)}
        />
      )}
    </div>
  );
}
