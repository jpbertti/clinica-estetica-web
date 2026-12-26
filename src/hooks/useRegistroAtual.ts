import { useQuery } from '@tanstack/react-query';

/**
 * O registro que a tela de edição vai mudar, lido do banco ao abrir (T-21). O
 * que vem da lista (`location.state`) pode ser de antes de uma venda ou de outra
 * pessoa ter salvado; gravar por cima dele apagava o novo.
 */
export function useRegistroAtual<T>(tipo: string, id: string | null | undefined, buscar: (id: string) => Promise<T | null>) {
  const { data, isPending } = useQuery({
    queryKey: ['registroAtual', tipo, id],
    enabled: !!id,
    queryFn: () => buscar(id as string),
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return { registro: data ?? null, carregando: !!id && isPending };
}
