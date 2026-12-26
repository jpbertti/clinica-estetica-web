import { useEffect, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { useFeature } from '@/features/flags/useFeature';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import {
  consultaAniversarios, consultaInsumos, consultaMeuPlano, consultaOrcamentos, consultaPendentes,
  consultaPrimeirosPassos, consultaRetornos, consultaSemConfirmacao,
} from './consultas';

/** Uma consulta lenta não segura a tela inteira: passado isso, o Painel abre com o que tem. */
const ESPERA_MAXIMA_MS = 2500;

/** Os cartões do Painel já têm resposta (ou erro)? Pede todos ao mesmo tempo. */
export function useCartoesProntos(clinicaId: string | null): boolean {
  const id = clinicaId ?? '';
  const { loading: planoCarregando } = useFeature('pacotes_produtos');
  const carregando = useQueries({
    queries: [
      consultaPendentes(id), consultaPrimeirosPassos(id), consultaMeuPlano(id), consultaSemConfirmacao(id),
      consultaRetornos(id), consultaAniversarios(id), consultaOrcamentos(id), consultaInsumos(id),
    ].map((q) => ({ ...q, ...DE_APOIO, enabled: !!clinicaId })) as { queryKey: readonly unknown[]; enabled: boolean }[],
    combine: (rs) => rs.some((r) => r.isLoading),
  });
  const [passou, setPassou] = useState(false);
  useEffect(() => {
    const espera = window.setTimeout(() => setPassou(true), ESPERA_MAXIMA_MS);
    return () => window.clearTimeout(espera);
  }, []);
  return passou || !(carregando || planoCarregando);
}
