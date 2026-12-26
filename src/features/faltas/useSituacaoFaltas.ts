import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { faltasRepo } from '@/repositories/faltas';

/** Situação da cliente na política de faltas (resumo da ficha e aba Faltas). */
export function useSituacaoFaltas(clinicaId: string | null, clienteId: string) {
  return useQuery({
    ...DE_APOIO,
    queryKey: ['faltas', clinicaId ?? '', clienteId, 'situacao'],
    enabled: !!clinicaId && !!clienteId,
    queryFn: () => faltasRepo.situacao(clinicaId as string, clienteId),
  });
}
