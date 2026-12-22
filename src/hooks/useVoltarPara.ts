import { useLocation } from 'react-router-dom';

/**
 * Para onde a tela volta (voltar, cancelar, depois de salvar): a origem que veio no
 * state da navegação (`{ voltar: '/caminho' }`), ou o padrão. Só aceita caminho interno.
 */
export function useVoltarPara(padrao: string): string {
  const voltar = (useLocation().state as { voltar?: unknown } | null)?.voltar;
  return typeof voltar === 'string' && voltar.startsWith('/') && !voltar.startsWith('//') ? voltar : padrao;
}
