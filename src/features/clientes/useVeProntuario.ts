import { useQuery } from '@tanstack/react-query';
import { prontuarioRepo } from '@/repositories/prontuario';

/**
 * Quem está logado vê o prontuário desta cliente? Enquanto carrega, ou se a
 * pergunta falhar, devolve null: a tela segue e o banco é quem protege.
 */
export function useVeProntuario(clinicaId: string | null, clienteId: string | null | undefined): boolean | null {
  const { data } = useQuery({
    queryKey: ['prontuario', 'pode-ver', clinicaId, clienteId],
    queryFn: () => prontuarioRepo.podeVer(clinicaId as string, clienteId as string),
    enabled: !!clinicaId && !!clienteId,
  });
  return data ?? null;
}
