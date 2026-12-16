// Mensagem pronta para uma cliente da lista de retornos ou de sumidas.
// WhatsApp: texto editável, abre a conversa e registra o contato.
// Pelo app: o servidor manda a notificação (com o texto da clínica) e o e-mail.
import { useState } from 'react';
import { Send } from 'lucide-react';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { linkWhatsApp } from '@/utils/links';
import { useT } from '@/i18n';
import { TEXTO_MAX } from './retornos';

export interface PedidoMensagem {
  via: 'whatsapp' | 'app';
  nome: string;
  telefone: string | null;
  temEmail: boolean;
  texto: string;
}

export function MensagemRetornoModal({
  pedido,
  enviando,
  onFechar,
  onEnviar,
}: {
  pedido: PedidoMensagem | null;
  enviando: boolean;
  onFechar: () => void;
  onEnviar: () => void;
}) {
  const t = useT();
  const [texto, setTexto] = useState(pedido?.texto ?? '');
  if (!pedido) return null;

  const abrirWhatsApp = () => {
    const base = linkWhatsApp(pedido.telefone);
    if (!base) return;
    window.open(`${base}?text=${encodeURIComponent(texto.trim())}`, '_blank', 'noopener,noreferrer');
    onEnviar();
  };

  const whatsapp = pedido.via === 'whatsapp';
  return (
    <Modal
      open
      onClose={onFechar}
      title={whatsapp ? t('retornos.msgTituloWhats') : t('retornos.msgTituloApp')}
      subtitle={pedido.nome}
      icon={whatsapp ? <WhatsAppIcon className="h-5 w-5" /> : <Send className="h-5 w-5" />}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="cancel" onClick={onFechar}>
            {t('comum.cancelar')}
          </Button>
          {whatsapp ? (
            <Button onClick={abrirWhatsApp} disabled={!texto.trim()}>
              {t('retornos.abrirWhats')}
            </Button>
          ) : (
            <Button onClick={onEnviar} loading={enviando}>
              {t('retornos.enviar')}
            </Button>
          )}
        </div>
      }
    >
      {whatsapp ? (
        <div>
          <label className="label" htmlFor="retorno-msg">
            {t('retornos.msgLabel')}
          </label>
          <textarea
            id="retorno-msg"
            value={texto}
            maxLength={TEXTO_MAX}
            onChange={(e) => setTexto(e.target.value)}
            rows={5}
            className="input-field resize-none"
          />
          <p className="mt-2 text-sm text-ink-muted">{t('retornos.msgDicaWhats')}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="rounded-2xl bg-bg p-4 text-base text-ink">{texto}</p>
          <p className="text-sm text-ink-muted">
            {pedido.temEmail ? t('retornos.msgDicaAppEmail') : t('retornos.msgDicaApp')}
          </p>
        </div>
      )}
    </Modal>
  );
}
