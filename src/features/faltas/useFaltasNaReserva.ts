import { useEffect, useState } from 'react';
import { faltasRepo } from '@/repositories/faltas';
import { captureError } from '@/lib/monitoring';
import { POLITICA_PADRAO, SITUACAO_VAZIA, type PoliticaFaltas, type SituacaoFaltas } from './faltas';

export interface FaltasNaReserva {
  /** Ainda carregando: a tela não decide nada antes. */
  carregando: boolean;
  situacao: SituacaoFaltas;
  politica: PoliticaFaltas;
}

/**
 * Política de faltas na reserva da própria cliente: se ela está bloqueada, se
 * a reserva pede sinal e qual é a taxa. Sem estado do React Query (o Checkout
 * é montado sem ele nos testes). Se a leitura falhar, segue sem restrição: o
 * banco recusa a reserva bloqueada e marca o sinal do mesmo jeito.
 */
export function useFaltasNaReserva(clinicaId: string | null | undefined, ativo = true): FaltasNaReserva {
  const ligado = ativo && !!clinicaId;
  const [estado, setEstado] = useState<FaltasNaReserva>({
    carregando: ligado,
    situacao: SITUACAO_VAZIA,
    politica: POLITICA_PADRAO,
  });

  useEffect(() => {
    if (!ligado || !clinicaId) {
      setEstado({ carregando: false, situacao: SITUACAO_VAZIA, politica: POLITICA_PADRAO });
      return;
    }
    let vivo = true;
    Promise.all([
      faltasRepo.minhaSituacao(clinicaId).catch((e) => {
        captureError(e, { onde: 'faltas.minhaSituacao' });
        return SITUACAO_VAZIA;
      }),
      faltasRepo.politica(clinicaId).catch((e) => {
        captureError(e, { onde: 'faltas.politicaNaReserva' });
        return POLITICA_PADRAO;
      }),
    ]).then(([situacao, politica]) => {
      if (vivo) setEstado({ carregando: false, situacao, politica });
    });
    return () => {
      vivo = false;
    };
  }, [ligado, clinicaId]);

  return estado;
}
