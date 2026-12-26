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
import { mostrarFalha } from './falhaAoCarregar';

/**
 * Repetição a cada 45s com a aba em foco, para a tela mostrar o que outra pessoa mudou.
 * Só nas telas em que isso importa (agenda, caixa e quem espera um pagamento cair):
 * em todas, cada aba parada custava uma dezena de consultas por ciclo.
 */
export const ATUALIZA_SOZINHA = { refetchInterval: 45_000, refetchIntervalInBackground: false } as const;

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
      // Sem internet, a consulta falha na hora. No padrão ("online") ela ficava parada
      // sem erro nem carregamento, e a tela mostrava vazio como se fosse verdade (T-19).
      networkMode: 'always',
      throwOnError: mostrarFalha,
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
