import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Building2, ChevronRight, CreditCard, CalendarX } from 'lucide-react';
import { useClinicSelection } from '@/stores/clinicSelection';
import { useAuth } from '@/stores/auth';
import { perfilRepo } from '@/repositories/perfil';
import { CpfModal } from '@/components/dialogs/CpfModal';
import { COLOR_PRIMARY, } from '@/theme/tokens';
import { useT } from '@/i18n';
import { PageHeader } from '@/components/common/PageHeader';
import { FlowSteps } from '@/components/common/FlowSteps';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';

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

  if (!data && !appointmentId) {
    return (
      <EmptyState
        className="min-h-[60dvh]"
        icon={<CalendarX />}
        title={t('nf.noBooking')}
        description={t('nf.noBookingDesc')}
        action={<Button onClick={() => navigate(`${prefix}/servicos`)}>{t('nf.toServices')}</Button>}
      />
    );
  }

  return (
    <div
      className="-mx-4 -mt-6 flex min-h-[calc(100dvh-7rem)] flex-col md:-mx-6 lg:-mx-8 bg-bg"
    >
      <div className="mx-auto w-full max-w-6xl">
        <div className="gutter pt-6">
          <FlowSteps passos={['horario', 'confirmacao', 'pagamento']} atual="pagamento" />
          <PageHeader back fit title={t('opt.header')} className="mb-0" />
        </div>

        <div className="px-4 py-6 md:px-6 lg:px-8">
          {/* Resumo */}
          <div className="rounded-[20px] bg-bg-card p-5 shadow-elev">
            <p className="text-center text-sm font-semibold text-primary/80">
              {t('opt.confirmedFor')}
            </p>
            <p className="mt-1 text-center font-display text-lg font-bold text-primary">
              {serviceName}
            </p>
            <div className="mt-4 flex items-center justify-between border-t pt-4 border-divider">
              <span className="text-sm font-semibold text-ink">
                {t('opt.total')}
              </span>
              <span className="num text-2xl font-bold text-primary">
                {servicePrice}
              </span>
            </div>
          </div>

          <p className="mt-6 text-center text-sm font-semibold text-ink-light">
            {t('opt.howPay')}
          </p>

          {/* Opções */}
          <div className="mt-4 space-y-3">
            <button type="button"
              onClick={pagarOnline}
              className="flex w-full items-center gap-4 rounded-[18px] bg-bg-card p-5 text-left transition active:scale-[.99] shadow-elev" style={{ border: `2px solid ${COLOR_PRIMARY}` }}
            >
              <span
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-primary/10 text-primary"
              >
                <CreditCard className="h-6 w-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-base font-bold text-primary">
                  {t('opt.payOnlineTitle')}
                </span>
                <span className="block text-sm text-ink-light">
                  {t('opt.payOnlineSub')}
                </span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-accent" />
            </button>

            <button type="button"
              onClick={pagarNaClinica}
              className="flex w-full items-center gap-4 rounded-[18px] bg-bg-card p-5 text-left transition active:scale-[.99] shadow-elev border border-divider"
            >
              <span
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-accent/10 text-accent"
              >
                <Building2 className="h-6 w-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-base font-bold text-primary">
                  {t('opt.payClinicTitle')}
                </span>
                <span className="block text-sm text-ink-light">
                  {t('opt.payClinicSub')}
                </span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-accent" />
            </button>
          </div>

          <p className="mt-8 text-center text-xs leading-relaxed text-ink-light">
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
