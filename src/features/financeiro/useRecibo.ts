// Recibo do fechamento de comissão: carrega os itens, mostra o documento e
// abre a impressão (o navegador salva em PDF).
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { comissoesRepo, type FechamentoComissao, type ItemComissao } from '@/repositories/comissoes';
import { humanizeError } from '@/lib/errors';

export function useRecibo() {
  const [recibo, setRecibo] = useState<{ fechamento: FechamentoComissao; itens: ItemComissao[] } | null>(null);
  useEffect(() => {
    if (!recibo) return;
    const id = window.setTimeout(() => window.print(), 50);
    return () => window.clearTimeout(id);
  }, [recibo]);
  const abrir = async (f: FechamentoComissao) => {
    try {
      setRecibo({ fechamento: f, itens: await comissoesRepo.itens(f.id) });
    } catch (e) {
      toast.error(humanizeError(e));
    }
  };
  return { recibo, abrir };
}

