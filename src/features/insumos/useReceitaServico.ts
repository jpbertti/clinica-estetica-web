// Estado da receita ("Insumos usados") nas telas de novo e editar serviço (11.4).
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { insumosRepo } from '@/repositories/insumos';
import { humanizeError } from '@/lib/errors';
import { itensDaReceita, receitaTemErro, type ItemReceita } from './insumos';

const VAZIO: ItemReceita[] = [];

/** Estado da receita na tela do serviço: carrega a salva e grava depois do serviço. */
export function useReceitaServico(servicoId: string | null) {
  const [itens, setItens] = useState<ItemReceita[]>(VAZIO);
  const [mudou, setMudou] = useState(false);
  const { data: salva } = useQuery({
    queryKey: ['insumos', 'receita', servicoId],
    enabled: !!servicoId,
    queryFn: () => insumosRepo.receita(servicoId as string),
  });
  useEffect(() => {
    if (salva && !mudou) setItens(salva.map((i) => ({ insumoId: i.insumoId, quantidade: String(i.quantidade) })));
  }, [salva, mudou]);

  return {
    itens,
    mudar: (n: ItemReceita[]) => {
      setItens(n);
      setMudou(true);
    },
    temErro: receitaTemErro(itens),
    /** Grava a receita, se mudou. Avisa e devolve false se o banco recusar (o serviço já ficou salvo). */
    async gravar(id: string, t: (k: string) => string): Promise<boolean> {
      if (!mudou) return true;
      try {
        await insumosRepo.salvarReceita(id, itensDaReceita(itens));
        return true;
      } catch (e) {
        toast.error(humanizeError(e, t('insumos.receita.erroSalvar')));
        return false;
      }
    },
  };
}

