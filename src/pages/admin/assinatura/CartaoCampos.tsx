import toast from 'react-hot-toast';
import { Copy, CreditCard, ExternalLink, Phone, User as UserIcon } from 'lucide-react';
import { PixIcon } from '@/components/icons/MarcaIcons';
import type { AssinaturaFaturaModel } from '@/types/models';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/dialogs/Modal';
import { moeda, mascaraTelefone } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import { cpfCnpjMask, fmtData, maskCard, maskExpiry, onlyDigits, type CartaoDigitado } from './assinaturaDados';

/** Campos do cartão (e do CPF/CNPJ de quem paga), usados no fluxo e no "Adicionar cartão". */
export function CartaoCampos({
  cpfCnpj,
  onCpfCnpj,
  cartao,
  onCartao,
  semCartao = false,
}: {
  cpfCnpj: string;
  onCpfCnpj: (v: string) => void;
  cartao: CartaoDigitado;
  onCartao: (c: CartaoDigitado) => void;
  /** PIX e boleto: só o CPF/CNPJ. */
  semCartao?: boolean;
}) {
  const t = useT();
  const set = (k: keyof CartaoDigitado, v: string) => onCartao({ ...cartao, [k]: v });
  return (
    <div className="flex flex-col gap-4">
      <Input
        label={t('assinatura.cpfCnpj')}
        value={cpfCnpj}
        onChange={(e) => onCpfCnpj(cpfCnpjMask(e.target.value))}
        placeholder="00.000.000/0000-00"
        inputMode="numeric"
        hint={t('assinar.cpfHint')}
      />
      {!semCartao && (
        <>
          <Input
            label={t('assinar.cardNumber')}
            value={cartao.numero}
            onChange={(e) => set('numero', maskCard(e.target.value))}
            placeholder="0000 0000 0000 0000"
            inputMode="numeric"
            autoComplete="cc-number"
            leftIcon={<CreditCard className="h-4 w-4" />}
          />
          <Input
            label={t('assinar.cardName')}
            value={cartao.nome}
            onChange={(e) => set('nome', e.target.value.toUpperCase())}
            placeholder={t('assinar.cardNamePh')}
            autoComplete="cc-name"
            leftIcon={<UserIcon className="h-4 w-4" />}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t('assinar.cardExpiry')}
              value={cartao.validade}
              onChange={(e) => set('validade', maskExpiry(e.target.value))}
              placeholder="MM/AA"
              inputMode="numeric"
              autoComplete="cc-exp"
            />
            <Input
              label="CVV"
              value={cartao.cvv}
              onChange={(e) => set('cvv', onlyDigits(e.target.value).slice(0, 4))}
              placeholder="123"
              inputMode="numeric"
              autoComplete="cc-csc"
            />
          </div>
          <Input
            label={t('assinar.cardPhone')}
            value={cartao.telefone}
            onChange={(e) => set('telefone', mascaraTelefone(e.target.value))}
            placeholder="(11) 98765-4321"
            inputMode="tel"
            leftIcon={<Phone className="h-4 w-4" />}
          />
        </>
      )}
    </div>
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
      icon={<PixIcon className="h-5 w-5" />}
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
              <Button className="w-full" leftIcon={<Copy className="h-4 w-4" />} onClick={copiar}>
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
