import { useLocation, useNavigate } from 'react-router-dom';
import { useArrastarLateral } from '@/hooks/useArrastarLateral';
import type { NavItem } from './types';

/**
 * Celular: arrastar a tela para o lado troca de aba da barra de baixo, na ordem dela
 * (para a esquerda → próxima; para a direita → anterior). Só vale na tela raiz de uma aba,
 * para não perder uma tela de detalhe com um arrasto sem querer; o "Mais" fica de fora.
 * O conteúdo acompanha um pouco o dedo e a tela nova entra deslizando do lado certo.
 * Uso: `<div ref={useArrastarEntreAbas(abas, ativo)}>…</div>` em volta do conteúdo.
 */
export function useArrastarEntreAbas(abas: NavItem[], ativo: boolean) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return useArrastarLateral({
    total: abas.length,
    indice: abas.findIndex((a) => a.to === pathname),
    ir: (i) => navigate(abas[i].to),
    ativo,
  });
}
