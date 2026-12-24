import toast from 'react-hot-toast';
import { t } from '@/i18n';

/**
 * Copiar (padrão do sistema, DESIGN.md › Avisos): todo botão de copiar chama
 * isto. Copia o texto e mostra o aviso flutuante do topo (some sozinho e tem o X);
 * se não der, mostra o aviso de erro. Sem a área de transferência moderna
 * (celular antigo, página sem HTTPS), copia pelo jeito antigo, com um campo escondido.
 * Devolve se copiou.
 */
export async function copiarTexto(texto: string, aviso: string): Promise<boolean> {
  const ok = (await pelaAreaDeTransferencia(texto)) || peloJeitoAntigo(texto);
  if (ok) toast.success(aviso);
  else toast.error(t('checkout.copyError'));
  return ok;
}

async function pelaAreaDeTransferencia(texto: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}

function peloJeitoAntigo(texto: string): boolean {
  if (typeof document === 'undefined' || typeof document.execCommand !== 'function') return false;
  const campo = document.createElement('textarea');
  campo.value = texto;
  campo.setAttribute('readonly', '');
  campo.style.position = 'fixed';
  campo.style.opacity = '0';
  document.body.appendChild(campo);
  campo.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    campo.remove();
  }
}
