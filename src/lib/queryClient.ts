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
      // Dados ficam "frescos" por 30s antes de revalidar em background.
      staleTime: 30_000,
      // Mantém em cache por 5min após a tela desmontar.
      gcTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});
