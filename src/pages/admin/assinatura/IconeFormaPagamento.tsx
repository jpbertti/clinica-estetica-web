import { FileText } from 'lucide-react';
import { PixIcon } from '@/components/icons/MarcaIcons';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Cartao = iconeSistema('cartao');

/**
 * Ícone da forma de pagamento da assinatura (resumo, cada cobrança e Meu plano do Painel).
 * Pix e cartão ilustrados; boleto segue de traço até ter desenho; sem forma, o cartão.
 */
export function IconeFormaPagamento({ forma }: { forma?: string | null }) {
  if (forma === 'pix') return <PixIcon />;
  if (forma === 'boleto') return <FileText />;
  return <Cartao />;
}
