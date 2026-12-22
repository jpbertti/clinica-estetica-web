import { useEffect, useState } from 'react';
import { pagamentosRepo } from '@/repositories/pagamentos';
import type { PassoReserva } from '@/components/common/FlowSteps';

/** Passos da contratação de pacote: contratar e, em seguida, agendar as sessões. */
export const PASSOS_PACOTE = ['contratar', 'sessoes'] as const;

/**
 * Passos da reserva do cliente (DESIGN.md › Fluxo de reserva). O pagamento só entra
 * quando a clínica cobra online e há o que cobrar — mesma regra da ConfirmacaoAgendamentoPage.
 */
export function usePassosReserva({
  clinicaId,
  valor,
  pacote,
  paraOutroCliente,
}: {
  clinicaId: string | null | undefined;
  valor: number;
  pacote?: boolean;
  paraOutroCliente?: boolean;
}): PassoReserva[] {
  const [pagaOnline, setPagaOnline] = useState(false);
  useEffect(() => {
    if (!clinicaId) return;
    let vivo = true;
    pagamentosRepo
      .getConfigPublica(clinicaId)
      .then((c) => {
        if (vivo) setPagaOnline(!!c?.ativo);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [clinicaId]);
  const comPagamento = pagaOnline && valor > 0 && !pacote && !paraOutroCliente;
  // O pagamento vem antes da confirmação: só se agenda depois de escolher como pagar.
  return comPagamento ? ['horario', 'pagamento', 'confirmacao'] : ['horario', 'confirmacao'];
}
