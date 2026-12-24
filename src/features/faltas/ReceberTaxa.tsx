// Receber a taxa de falta no caixa aberto: escolhe a forma e confirma (13.2).
// Usado na ficha (num modal) e no caixa do próximo atendimento.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { useQueryClient } from '@tanstack/react-query';
import { FiltroChips } from '@/components/common/ItemCard';
import { Button } from '@/components/ui/Button';
import { faltasRepo } from '@/repositories/faltas';
import { humanizeError } from '@/lib/errors';
import { moeda } from '@/utils/format';
import { useT } from '@/i18n';
import { FORMAS_TAXA, type FormaTaxa } from './faltas';

export function ReceberTaxa({
  ocorrenciaId,
  valor,
  onRecebida,
}: {
  ocorrenciaId: string;
  valor: number;
  onRecebida?: () => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const [forma, setForma] = useState<FormaTaxa>('dinheiro');
  const [salvando, setSalvando] = useState(false);

  const receber = async () => {
    setSalvando(true);
    try {
      await faltasRepo.receberTaxa(ocorrenciaId, forma);
      toast.success(t('faltas.taxaRecebida'));
      await qc.invalidateQueries({ queryKey: ['faltas'] });
      onRecebida?.();
    } catch (e) {
      toast.error(humanizeError(e, t('faltas.erroReceber')));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <FiltroChips<FormaTaxa>
        opcoes={FORMAS_TAXA.map((f) => ({ key: f, label: t(`formaPagamento.${f}`) }))}
        valor={forma}
        onChange={setForma}
      />
      <Button onClick={receber} loading={salvando} className="self-end">
        {t('faltas.receberValor', { valor: moeda(valor) })}
      </Button>
    </div>
  );
}
