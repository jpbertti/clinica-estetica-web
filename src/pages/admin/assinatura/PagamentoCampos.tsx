import toast from 'react-hot-toast';
import { ExternalLink, Receipt } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { PixIcon } from '@/components/icons/MarcaIcons';
import type { AssinaturaFaturaModel } from '@/types/models';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/dialogs/Modal';
import { moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import { cpfCnpjMask, fmtData } from './assinaturaDados';

const Copiar = iconeSistema('copiar');

/**
 * CPF/CNPJ de quem paga. O cartão não é digitado no app (item 2.14): a
 * clínica o informa na página de pagamento do Asaas.
 */
export function CpfCnpjCampo({ cpfCnpj, onCpfCnpj }: { cpfCnpj: string; onCpfCnpj: (v: string) => void }) {
  const t = useT();
  return (
    <Input
      label={t('assinatura.cpfCnpj')}
      value={cpfCnpj}
      onChange={(e) => onCpfCnpj(cpfCnpjMask(e.target.value))}
      placeholder="00.000.000/0000-00"
      inputMode="numeric"
      hint={t('assinar.cpfHint')}
    />
  );
}

/** Pagar uma fatura em aberto: PIX copia e cola (com QR quando houver) ou a fatura/boleto. */
export function PagarFaturaModal({
  fatura,
  qrBase64,
  onClose,
}: {
  fatura: Pick<AssinaturaFaturaModel, 'valor' | 'vencimento' | 'pixPayload' | 'urlFatura'> | null;
  qrBase64?: string;
  onClose: () => void;
}) {
  const t = useT();
  const lang = useI18n((st) => st.lang);
  const copiar = async () => {
    if (!fatura?.pixPayload) return;
    try {
      await navigator.clipboard.writeText(fatura.pixPayload);
      toast.success(t('checkout.pixCopied'));
    } catch {
      toast.error(t('checkout.copyError'));
    }
  };
  return (
    <Modal
      open={!!fatura}
      onClose={onClose}
      title={t('assinar.payInvoice')}
      subtitle={fatura ? t('assinar.payInvoiceSub', { valor: moeda(fatura.valor), data: fmtData(fatura.vencimento, lang) }) : undefined}
      icon={fatura?.pixPayload ? <PixIcon className="h-5 w-5" /> : <Receipt className="h-5 w-5" />}
      size="sm"
      footer={
        <div className="flex justify-end">
          <Button variant="text" onClick={onClose}>
            {t('comum.fechar')}
          </Button>
        </div>
      }
    >
      {fatura && (
        <div className="flex flex-col items-center gap-4 text-center">
          {qrBase64 && (
            <img
              loading="lazy"
              decoding="async"
              src={`data:image/png;base64,${qrBase64}`}
              alt={t('assinar.pixQr')}
              className="h-48 w-48 rounded-xl border border-divider"
            />
          )}
          {fatura.pixPayload && (
            <>
              <p className="text-sm text-ink-muted">{t('assinar.pixHow')}</p>
              <p className="num w-full break-all rounded-xl bg-bg p-3 text-left text-xs text-ink">{fatura.pixPayload}</p>
              <Button className="w-full" leftIcon={<Copiar />} onClick={copiar}>
                {t('checkout.copyPix')}
              </Button>
            </>
          )}
          {fatura.urlFatura && (
            <a href={fatura.urlFatura} target="_blank" rel="noreferrer" className="link-action inline-flex items-center gap-1 text-sm">
              {t('assinatura.openInvoice')} <ExternalLink className="h-4 w-4" />
            </a>
          )}
        </div>
      )}
    </Modal>
  );
}
