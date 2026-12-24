// Mandar os parabéns a uma aniversariante (12.3). Primeiro a clínica escolhe o
// canal: o servidor cria o cupom de presente (uma vez no ano, só dela) e devolve
// o texto pronto. WhatsApp: o texto fica editável e o botão abre a conversa.
// Pelo app: o servidor já manda a notificação e o e-mail.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Gift, Send } from 'lucide-react';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { linkWhatsApp } from '@/utils/links';
import { dataBR } from '@/utils/format';
import { humanizeError } from '@/lib/errors';
import { useI18n, useT } from '@/i18n';
import { aniversariosRepo } from '@/repositories/aniversarios';
import { hojeLocal } from '@/features/aniversarios/nascimento';
import {
  TEXTO_MAX,
  textoComLink,
  textoPresente,
  type Aniversariante,
  type CanalParabens,
  type ConfigAniversario,
} from './aniversarios';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Aniversario = iconeSistema('aniversario');

export function ParabensModal({
  clinicaId,
  cliente,
  config,
  onFechar,
  onEnviado,
}: {
  clinicaId: string;
  cliente: Aniversariante | null;
  config: ConfigAniversario;
  onFechar: () => void;
  onEnviado: () => void;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [enviando, setEnviando] = useState<CanalParabens | null>(null);
  const [texto, setTexto] = useState<string | null>(null);
  if (!cliente) return null;

  const whats = linkWhatsApp(cliente.telefone);
  const podeApp = cliente.recebeApp && !cliente.appEm;

  const enviar = async (canal: CanalParabens) => {
    setEnviando(canal);
    try {
      const r = await aniversariosRepo.enviar(clinicaId, cliente.clienteId, canal);
      onEnviado();
      if (canal === 'whatsapp') {
        setTexto(textoComLink(r.texto, window.location.origin, r.link));
      } else {
        toast.success(r.email ? t('aniversarios.enviadoAppEmail') : t('aniversarios.enviadoAppSo'));
        onFechar();
      }
    } catch (e) {
      toast.error(humanizeError(e));
    } finally {
      setEnviando(null);
    }
  };

  const abrirWhatsApp = () => {
    if (!whats || !texto) return;
    window.open(`${whats}?text=${encodeURIComponent(texto.trim())}`, '_blank', 'noopener,noreferrer');
    onFechar();
  };

  const presente = cliente.cupomCodigo
    ? t('aniversarios.cupomJaCriado', { codigo: cliente.cupomCodigo })
    : config.presenteAtivo
      ? t('aniversarios.presentePrevia', {
          presente: textoPresente(config.presenteTipo, config.presenteValor),
          dias: config.presenteDias,
        })
      : t('aniversarios.semPresente');

  if (texto !== null) {
    return (
      <Modal
        open
        onClose={onFechar}
        title={t('aniversarios.msgTituloWhats')}
        subtitle={cliente.nome}
        icon={<WhatsAppIcon className="h-5 w-5" />}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="cancel" onClick={onFechar}>
              {t('comum.fechar')}
            </Button>
            <Button onClick={abrirWhatsApp} disabled={!texto.trim() || !whats}>
              {t('retornos.abrirWhats')}
            </Button>
          </div>
        }
      >
        <label className="label" htmlFor="parabens-msg">
          {t('retornos.msgLabel')}
        </label>
        <textarea
          id="parabens-msg"
          value={texto}
          maxLength={TEXTO_MAX + 200}
          onChange={(e) => setTexto(e.target.value)}
          rows={6}
          className="input-field resize-none"
        />
        <p className="mt-2 text-sm text-ink-muted">{t('retornos.msgDicaWhats')}</p>
      </Modal>
    );
  }

  const quando =
    cliente.aniversario === hojeLocal()
      ? t('aniversarios.fazHoje', { idade: cliente.idade })
      : t('aniversarios.fazEm', { data: dataBR(cliente.aniversario, lang), idade: cliente.idade });

  return (
    <Modal
      open
      onClose={onFechar}
      title={t('aniversarios.mandar')}
      subtitle={cliente.nome}
      icon={<Aniversario />}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="cancel" onClick={onFechar}>
            {t('comum.cancelar')}
          </Button>
          {whats && (
            <Button
              variant="outline"
              leftIcon={<WhatsAppIcon className="h-4 w-4" />}
              loading={enviando === 'whatsapp'}
              disabled={enviando !== null}
              onClick={() => enviar('whatsapp')}
            >
              {t('aniversarios.pelaWhats')}
            </Button>
          )}
          {podeApp && (
            <Button
              leftIcon={<Send className="h-4 w-4" />}
              loading={enviando === 'app'}
              disabled={enviando !== null}
              onClick={() => enviar('app')}
            >
              {t('aniversarios.peloApp')}
            </Button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-base text-ink">{quando}</p>
        <p className="flex items-start gap-2 rounded-2xl bg-bg p-4 text-base text-ink">
          <Gift className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
          <span>{presente}</span>
        </p>
        {podeApp && (
          <p className="text-sm text-ink-muted">{cliente.temEmail ? t('aniversarios.dicaAppEmail') : t('aniversarios.dicaApp')}</p>
        )}
        {cliente.appEm && (
          <p className="text-sm text-ink-muted">{t('aniversarios.enviadoApp', { data: dataBR(cliente.appEm.slice(0, 10), lang) })}</p>
        )}
        {!cliente.recebeApp && <p className="text-sm text-ink-muted">{t('retornos.naoRecebe')}</p>}
        {!whats && <p className="text-sm text-ink-muted">{t('aniversarios.semTelefone')}</p>}
      </div>
    </Modal>
  );
}
