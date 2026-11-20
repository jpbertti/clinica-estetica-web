import { useLocation } from 'react-router-dom';

/**
 * As telas de "Acessos" do profissional (Caixa, Clientes, Lista de espera,
 * Produtos, Modelos) reaproveitam páginas do admin. No layout do profissional
 * elas precisam de uma seta de voltar para o início; no admin, não.
 * Uso: `<PageHeader back={useProfBack()} … />`.
 */
export function useProfBack(): string | undefined {
  const { pathname } = useLocation();
  return pathname.startsWith('/profissional') ? '/profissional/inicio' : undefined;
}
