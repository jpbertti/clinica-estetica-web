import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Building2, ChevronRight, CreditCard, CalendarX } from 'lucide-react';
import { useClinicSelection } from '@/stores/clinicSelection';
import { useAuth } from '@/stores/auth';
import { perfilRepo } from '@/repositories/perfil';
import { CpfModal } from '@/components/dialogs/CpfModal';
import { useT } from '@/i18n';
import { PageHeader } from '@/components/common/PageHeader';
import { FlowSteps } from '@/components/common/FlowSteps';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import type { EstadoPagamento } from '@/types/navegacao';
import { CampoCupom } from '@/features/cuponsClinica/CampoCupom';
import { esquecerCupomDoLink, lerCupomDoLink } from '@/features/cuponsClinica/cupons';
import type { CupomNoAgendamento } from '@/repositories/cuponsClinica';
import { moeda } from '@/utils/format';

/**
 * Tela exibida logo após o agendamento ser criado: o cliente escolhe entre
 * pagar na clínica (vai direto ao sucesso) ou pagar online (vai ao checkout).
 * O cupom da clínica (item 12.8) entra aqui e vale para as duas formas.
 */
export default function OpcoesPagamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const stateData: EstadoPagamento = (useLocation().state as EstadoPagamento | null) ?? {};
  const data = stateData.bookingData;
  const appointmentId = stateData.appointmentId;
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  const userId = useAuth((s) => s.userId);
  const [showCpf, setShowCpf] = useState(false);
  const [cupom, setCupom] = useState<CupomNoAgendamento | null>(null);
  const [codigoDoLink] = useState(() => lerCupomDoLink(slug));

  const serviceName = data?.serviceName ?? t('comum.procedimento');
  const servicePrice = data?.price ?? t('comum.aConsultar');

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
        title={t('naoEncontrado.noBooking')}
        description={t('naoEncontrado.noBookingDesc')}
        action={<Button onClick={() => navigate(`${prefix}/servicos`)}>{t('naoEncontrado.toServices')}</Button>}
      />
    );
  }

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-6xl flex-1 pt-6">
        <FlowSteps passos={['horario', 'confirmacao', 'pagamento']} atual="pagamento" />
        <PageHeader back fit title={t('opcoesPagamento.header')} className="mb-0" />

        <div className="space-y-8 py-6">
          {/* Resumo: o que foi agendado e quanto custa */}
          <section className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
            <div className="p-5">
              <p className="eyebrow-sm">{t('opcoesPagamento.confirmedFor')}</p>
              <p className="font-display text-xl font-bold text-primary">{serviceName}</p>
            </div>
            <div className="flex items-center justify-between border-t border-divider px-5 py-4">
              <span className="eyebrow-sm">{t('opcoesPagamento.total')}</span>
              <span className="flex flex-col items-end">
                {cupom && <span className="num text-sm text-ink-muted line-through">{moeda(cupom.valorOriginal)}</span>}
                <span key={cupom?.total ?? 'cheio'} className="anim-swap num text-xl font-bold text-primary">
                  {cupom ? moeda(cupom.total) : servicePrice}
                </span>
              </span>
            </div>
          </section>

          {appointmentId && (
            <CampoCupom
              agendamentoId={appointmentId}
              codigoDoLink={codigoDoLink}
              onMudou={setCupom}
              onUsouCodigoDoLink={() => esquecerCupomDoLink(slug)}
            />
          )}

          {/* Escolha: online ou na clínica */}
          <section>
            <p className="eyebrow">{t('opcoesPagamento.eyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('opcoesPagamento.howPay')}</h2>
            <div className="mt-4 space-y-3">
              <Opcao
                icone={<CreditCard />}
                titulo={t('opcoesPagamento.payOnlineTitle')}
                descricao={t('opcoesPagamento.payOnlineSub')}
                onClick={pagarOnline}
              />
              <Opcao
                icone={<Building2 />}
                titulo={t('opcoesPagamento.payClinicTitle')}
                descricao={t('opcoesPagamento.payClinicSub')}
                onClick={pagarNaClinica}
              />
            </div>
            <p className="mt-4 text-sm text-ink-muted">{t('opcoesPagamento.note')}</p>
          </section>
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

/** Cartão de escolha (DESIGN.md › Lista de atalhos, "fora da regra"): nome em Playfair e seta dourada. */
function Opcao({
  icone,
  titulo,
  descricao,
  onClick,
}: {
  icone: React.ReactNode;
  titulo: string;
  descricao: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press flex w-full items-center gap-4 rounded-2xl border border-divider bg-bg-card p-4 text-left shadow-card transition-colors hover:border-primary/40"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary [&>svg]:h-5 [&>svg]:w-5">
        {icone}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-base font-bold text-primary">{titulo}</span>
        <span className="block text-sm text-ink-muted">{descricao}</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-accent" />
    </button>
  );
}
