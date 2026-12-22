/**
 * Cliente TanStack Query — cache, revalidação e retry para chamadas de dados.
 *
 * Migração gradual: os repositórios continuam funcionando como estão. Quando
 * for refatorar uma tela, troque o `useState`/`useEffect` por `useQuery`
 * (leitura) e `useMutation` (escrita) usando estas defaults.
 *
 * Convenção de query keys: ['recurso', clinicaId, ...filtros]
 *   ex.: ['agendamentos', clinicaId, { dia }]
 *        ['produtos', clinicaId]
 */
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Dados ficam "frescos" por 15s; depois revalidam em background.
      staleTime: 15_000,
      // Mantém em cache por 5min após a tela desmontar.
      gcTime: 5 * 60_000,
      retry: 1,
      // Atualização automática (sem F5): revalida ao voltar para a aba,
      // ao reconectar e ao remontar a tela.
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      refetchOnMount: true,
      // Polling leve enquanto a aba está em foco (não roda em background),
      // pra refletir mudanças feitas por outros usuários sem recarregar.
      refetchInterval: 45_000,
      refetchIntervalInBackground: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

/**
 * Salvou algo que outras telas mostram (ex.: foto de produto, serviço ou perfil):
 * marca todas as consultas como velhas. As telas abertas buscam de novo na hora e
 * as outras ao abrir, sem esperar os 15s do `staleTime` nem precisar de F5.
 */
export const atualizarTelas = () => queryClient.invalidateQueries();
