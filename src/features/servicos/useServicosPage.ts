// Dados e estado da tela de serviços da clínica (cliente). A tela só compõe.
import { useEffect, useMemo, useReducer, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { packagesRepo } from '@/repositories/packages';
import { professionalsRepo } from '@/repositories/professionals';
import type { HorarioClinicaRow } from '@/repositories/professionals';
import { promotionsRepo } from '@/repositories/promotions';
import { servicesRepo } from '@/repositories/services';
import { evaluationsRepo } from '@/repositories/evaluations';
import { clinicasRepo } from '@/repositories/clinicas';
import type { EvaluationModel, ProfessionalModel } from '@/types/models';
import {
  estadoInicial,
  filtrarServicos,
  filtroAvancadoAtivo,
  montarDados,
  servicosReducer,
} from './estadoServicos';

/** Espera depois da última tecla antes de buscar. */
const ESPERA_BUSCA_MS = 500;

export function useServicosPage({
  clinicaId,
  initialCategory,
  initialServiceId,
}: {
  clinicaId: string | null;
  initialCategory?: string;
  initialServiceId?: string;
}) {
  const [estado, dispatch] = useReducer(servicosReducer, initialCategory ?? null, estadoInicial);
  const debounceRef = useRef<number | null>(null);

  const { data: pageData, isLoading: loading } = useQuery({
    queryKey: ['cliente', 'servicos-page', clinicaId],
    enabled: !!clinicaId,
    queryFn: async () => {
      const cId = clinicaId as string;
      const [srvs, cats, pkgs, promos, profs, avals, hours] = await Promise.all([
        servicesRepo.listActive(cId),
        servicesRepo.listCategories(cId),
        packagesRepo.listTemplates(cId, true),
        promotionsRepo.listActive(cId),
        professionalsRepo.listClinicPublic(cId).catch(() => [] as ProfessionalModel[]),
        evaluationsRepo.listByClinic(cId).catch(() => [] as EvaluationModel[]),
        professionalsRepo.getClinicHours(cId).catch(() => ({}) as Record<number, HorarioClinicaRow>),
      ]);
      return {
        srvs,
        cats,
        pkgs,
        promos,
        profs: profs as ProfessionalModel[],
        avals: avals as EvaluationModel[],
        hours,
      };
    },
  });

  const dados = useMemo(() => montarDados(pageData), [pageData]);

  // Nota da clínica: mesma consulta e mesmo cache da lista de clínicas, para os
  // números baterem. Se falhar, a página segue sem a nota no topo.
  const { data: vitrine } = useQuery({
    queryKey: ['cliente', 'clinicas-vitrine'],
    queryFn: () => clinicasRepo.vitrine().catch(() => null),
  });
  const resumo = (clinicaId && vitrine?.[clinicaId]) || null;

  // Chegou apontando para um serviço (ex.: atalho da home): abre na categoria dele, com destaque.
  useEffect(() => {
    if (!pageData || !initialServiceId) return;
    const alvo = pageData.srvs.find((s) => s.id === initialServiceId);
    if (alvo) dispatch({ type: 'servicoInicial', servico: alvo });
  }, [pageData, initialServiceId]);

  const onSearchChange = (q: string) => {
    dispatch({ type: 'digitarBusca', q });
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    if (!q) return;
    debounceRef.current = window.setTimeout(async () => {
      if (q.length < 2 || !clinicaId) return;
      dispatch({ type: 'buscando', valor: true });
      try {
        dispatch({ type: 'resultadosBusca', resultados: await servicesRepo.search(clinicaId, q) });
      } finally {
        dispatch({ type: 'buscando', valor: false });
      }
    }, ESPERA_BUSCA_MS);
  };

  const { services } = dados;
  const { categoriaSelecionada, maxPrice, sortBy } = estado;
  const servicosFiltrados = useMemo(
    () => filtrarServicos(services, categoriaSelecionada, maxPrice, sortBy),
    [services, categoriaSelecionada, maxPrice, sortBy],
  );

  return {
    dados,
    loading,
    resumo,
    estado,
    dispatch,
    servicosFiltrados,
    advancedActive: filtroAvancadoAtivo(maxPrice, sortBy),
    onSearchChange,
  };
}

export type ServicosPageState = ReturnType<typeof useServicosPage>;
