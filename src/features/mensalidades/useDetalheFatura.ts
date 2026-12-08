import { dataBR } from '@/utils/format';
import { useT } from '@/i18n';
import { diasAtraso, type MensalidadeClinica, type MensalidadeFatura, type Situacao } from './mensalidades';

/** Texto de apoio de uma cobrança: vencimento, pagamento, atraso e forma. */
export function useDetalheFatura() {
  const t = useT();
  const forma = (f: string | null) => (f ? t(`men.forma.${f}`) : null);
  return (situacao: Situacao, fatura: MensalidadeFatura | null, clinica?: MensalidadeClinica) => {
    if (!fatura) {
      if (situacao === 'teste' && clinica?.trialAte) return t('men.trialUntil', { data: dataBR(clinica.trialAte) });
      return t('men.noInvoice');
    }
    const venc = fatura.vencimento ? dataBR(fatura.vencimento) : '';
    if (situacao === 'pago') {
      return [t('men.dueOn', { data: venc }), fatura.pagoEm ? t('men.paidOn', { data: dataBR(new Date(fatura.pagoEm)) }) : null, forma(fatura.formaPagamento)]
        .filter(Boolean)
        .join(' · ');
    }
    if (situacao === 'vencido') {
      const n = diasAtraso(fatura);
      return [t('men.dueWas', { data: venc }), n === 1 ? t('men.lateOne') : n > 1 ? t('men.lateMany', { n }) : null].filter(Boolean).join(' · ');
    }
    return [t('men.dueOn', { data: venc }), forma(fatura.formaPagamento)].filter(Boolean).join(' · ');
  };
}
