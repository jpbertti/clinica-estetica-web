import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Building2, ChevronRight, CreditCard } from 'lucide-react';
import { useClinicSelection } from '@/stores/clinicSelection';
import { useAuth } from '@/stores/auth';
import { perfilRepo } from '@/repositories/perfil';
import { CpfModal } from '@/components/dialogs/CpfModal';
import { useT } from '@/i18n';
import { PageHeader } from '@/components/common/PageHeader';
import { FlowSteps } from '@/components/common/FlowSteps';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { usePassosReserva } from '@/hooks/usePassosReserva';
import type { DadosAgendamento, FormaPagamentoReserva } from '@/types/navegacao';
import { useFaltasNaReserva } from '@/features/faltas/useFaltasNaReserva';
import { AvisoSinalExigido } from '@/features/faltas/AvisosReserva';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioAgenda = iconeSistema('vazio-agenda');

/**
 * Passo 2 da reserva (quando a clínica cobra online): a cliente escolhe entre
 * pagar online ou na clínica. Nada é gravado aqui; a escolha segue para a
 * confirmação, que grava o agendamento e, se for online, leva ao checkout.
 * O cupom da clínica (item 12.8) é digitado na confirmação, no passo seguinte.
 * Com faltas anteriores (13.2), a clínica pode exigir o sinal: aí não há
 * "pagar na clínica".
 */
export default function OpcoesPagamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const data = (useLocation().state as { bookingData?: DadosAgendamento } | null)?.bookingData;
  const clinicaId = useClinicSelection((s) => s.id);
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  const userId = useAuth((s) => s.userId);
  const [showCpf, setShowCpf] = useState(false);
  const passos = usePassosReserva({
    clinicaId,
    valor: data?.priceValue ?? 0,
    pacote: !!data?.pacote,
    paraOutroCliente: !!data?.clientId,
  });
  const faltas = useFaltasNaReserva(clinicaId, !!data && !data.clientId && !data.pacote);
  const exigeSinal = faltas.situacao.exigeSinal;

  const serviceName = data?.serviceName ?? t('comum.procedimento');
  const servicePrice = data?.price ?? t('comum.aConsultar');

  const seguir = (formaPagamento: FormaPagamentoReserva) => {
    navigate(`${prefix}/confirmacao-agendamento`, { state: { bookingData: { ...data, formaPagamento } } });
  };

  // Pagamento online exige CPF (gateway). Coleta uma única vez se não houver.
  const pagarOnline = async () => {
    if (!userId) return seguir('online');
    try {
      const cpf = await perfilRepo.getCpf(userId);
      if (cpf) seguir('online');
      else setShowCpf(true);
    } catch {
      setShowCpf(true);
    }
  };

  if (!data) {
    return (
      <EmptyState
        className="min-h-[60dvh]"
        icon={<VazioAgenda />}
        title={t('naoEncontrado.noBooking')}
        description={t('naoEncontrado.noBookingDesc')}
        action={<Button onClick={() => navigate(`${prefix}/servicos`)}>{t('naoEncontrado.toServices')}</Button>}
      />
    );
  }

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-6xl flex-1 pt-6">
        <FlowSteps passos={passos} atual="pagamento" />
        <PageHeader back fit title={t('opcoesPagamento.header')} className="mb-0" />

        <div className="space-y-8 py-6">
          {/* Resumo: o que vai ser agendado e quanto custa */}
          <section className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
            <div className="p-5">
              <p className="eyebrow-sm">{t('confirmacao.service')}</p>
              <p className="font-display text-xl font-bold text-primary">{serviceName}</p>
            </div>
            <div className="flex items-center justify-between border-t border-divider px-5 py-4">
              <span className="eyebrow-sm">{t('opcoesPagamento.total')}</span>
              <span className="num text-xl font-bold text-primary">{servicePrice}</span>
            </div>
          </section>

          {/* Escolha: online ou na clínica */}
          <section>
            <p className="eyebrow">{t('opcoesPagamento.eyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('opcoesPagamento.howPay')}</h2>
            {exigeSinal && <AvisoSinalExigido className="mt-4" pct={faltas.situacao.pctSinal} />}
            <div className="mt-4 space-y-3">
              <Opcao
                icone={<CreditCard />}
                titulo={t('opcoesPagamento.payOnlineTitle')}
                descricao={t('opcoesPagamento.payOnlineSub')}
                onClick={pagarOnline}
              />
              {!faltas.carregando && !exigeSinal && (
                <Opcao
                  icone={<Building2 />}
                  titulo={t('opcoesPagamento.payClinicTitle')}
                  descricao={t('opcoesPagamento.payClinicSub')}
                  onClick={() => seguir('clinica')}
                />
              )}
            </div>
            {!exigeSinal && <p className="mt-4 text-sm text-ink-muted">{t('opcoesPagamento.note')}</p>}
          </section>
        </div>
      </div>

      {showCpf && userId && (
        <CpfModal
          userId={userId}
          onDone={() => {
            setShowCpf(false);
            seguir('online');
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
