// Entregar o produto do orçamento aprovado: a forma de pagamento e, no
// crédito, as parcelas. A venda entra no caixa aberto pelo valor do orçamento.
import { useState } from 'react';
import { PackageCheck } from 'lucide-react';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { moeda } from '@/utils/format';
import { useT } from '@/i18n';
import type { ItemOrcamento } from '@/repositories/orcamentos';
import { rotuloQuantidade } from './ItensOrcamento';

export const FORMAS_ENTREGA = ['dinheiro', 'pix', 'cartao_credito', 'cartao_debito', 'transferencia'] as const;

export function EntregarProdutoModal({
  item,
  entregando,
  onFechar,
  onEntregar,
}: {
  item: ItemOrcamento | null;
  entregando: boolean;
  onFechar: () => void;
  onEntregar: (forma: string, parcelas: number) => void;
}) {
  const t = useT();
  const [forma, setForma] = useState<string>('pix');
  const [parcelas, setParcelas] = useState(1);
  return (
    <Modal
      open={!!item}
      onClose={onFechar}
      size="sm"
      icon={<PackageCheck className="h-5 w-5" />}
      title={t('orcamento.entregarTitulo')}
      subtitle={item ? `${item.nome} · ${rotuloQuantidade(t, 'produto', item.quantidade)} · ${moeda(item.valorFinal)}` : undefined}
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-muted">{t('orcamento.entregarTexto')}</p>
        <div>
          <label className="label" htmlFor="entrega-forma">{t('orcamento.formaPagamento')}</label>
          <select id="entrega-forma" className="input-field" value={forma} onChange={(e) => setForma(e.target.value)}>
            {FORMAS_ENTREGA.map((f) => (
              <option key={f} value={f}>{t(`formaPagamento.${f}`)}</option>
            ))}
          </select>
        </div>
        {forma === 'cartao_credito' && (
          <div>
            <label className="label" htmlFor="entrega-parcelas">{t('orcamento.parcelas')}</label>
            <select id="entrega-parcelas" className="input-field" value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>{n}x</option>
              ))}
            </select>
          </div>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="cancel" onClick={onFechar} disabled={entregando}>
            {t('comum.cancelar')}
          </Button>
          <Button loading={entregando} onClick={() => onEntregar(forma, forma === 'cartao_credito' ? parcelas : 1)}>
            {t('orcamento.entregarConfirmar')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
