import { Button } from '@/components/ui/Button';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { linkWhatsApp } from '@/utils/links';
import { useT } from '@/i18n';
import { linkLigar } from './confirmacao';

const Telefone = iconeSistema('telefone');
const Whatsapp = iconeSistema('whatsapp');

/**
 * Ligar e WhatsApp para a cliente que não confirmou (13.6). O WhatsApp abre
 * com a mensagem pronta; sem telefone, os dois botões somem.
 */
export function ContatoCliente({
  telefone,
  mensagem,
  className,
  tamanho = 'md',
}: {
  telefone: string | null | undefined;
  mensagem: string;
  className?: string;
  tamanho?: 'sm' | 'md';
}) {
  const t = useT();
  const tel = linkLigar(telefone);
  const whats = linkWhatsApp(telefone);
  if (!tel && !whats) return null;
  return (
    <div className={className ?? 'flex flex-wrap gap-2'}>
      {tel && (
        <Button
          size={tamanho}
          variant="outline"
          leftIcon={<Telefone />}
          onClick={() => {
            window.location.href = tel;
          }}
        >
          {t('presenca.ligar')}
        </Button>
      )}
      {whats && (
        <Button
          size={tamanho}
          variant="outline"
          leftIcon={<Whatsapp />}
          onClick={() => window.open(`${whats}?text=${encodeURIComponent(mensagem)}`, '_blank', 'noopener,noreferrer')}
        >
          {t('presenca.whatsapp')}
        </Button>
      )}
    </div>
  );
}
