// Consultas dos cartões do Painel do admin, num lugar só. O Painel pede todas de uma vez e só
// troca o esqueleto pelo conteúdo quando elas respondem: antes, cada cartão aparecia no seu
// tempo e empurrava os de baixo (P-19 da auditoria).
import { appointmentsRepo } from '@/repositories/appointments';
import { aniversariosRepo } from '@/repositories/aniversarios';
import { confirmacaoRepo } from '@/repositories/confirmacao';
import { insumosRepo } from '@/repositories/insumos';
import { onboardingRepo } from '@/repositories/onboarding';
import { orcamentosRepo } from '@/repositories/orcamentos';
import { professionalsRepo } from '@/repositories/professionals';
import { retornosRepo } from '@/repositories/retornos';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import { somarDias } from '@/features/aniversarios/aniversarios';
import { hojeLocal } from '@/features/aniversarios/nascimento';
import { resumoAbertos } from '@/features/orcamentos/conversao';
import { ATUALIZA_SOZINHA } from '@/lib/queryClient';

export const consultaPendentes = (clinicaId: string, profissionalId?: string) => ({
  ...ATUALIZA_SOZINHA,
  queryKey: ['pendentes', clinicaId, profissionalId ?? null],
  queryFn: () =>
    appointmentsRepo.listAll({ clinicaId, status: 'pendente', ...(profissionalId ? { profissionalId } : {}) }),
});

export const consultaPrimeirosPassos = (clinicaId: string) => ({
  queryKey: ['admin', 'primeiros-passos', clinicaId],
  queryFn: () => onboardingRepo.getStatus(clinicaId),
});

/** A pessoa logada é admin e ainda não atende: o convite "Você também atende?" (T-52). */
export const consultaAdminSemAtender = (userId: string, clinicaId: string) => ({
  queryKey: ['admin', 'sem-atender', clinicaId, userId],
  queryFn: () => professionalsRepo.adminSemAtender(userId, clinicaId),
});

export const consultaMeuPlano = (clinicaId: string) => ({
  queryKey: ['admin', 'assinatura-resumo', clinicaId],
  queryFn: () => subscriptionsRepo.getByClinica(clinicaId),
});

export const consultaSemConfirmacao = (clinicaId: string) => ({
  queryKey: ['confirmacao', 'sem', clinicaId],
  queryFn: () => confirmacaoRepo.semConfirmacao(clinicaId),
});

export const consultaRetornos = (clinicaId: string) => ({
  queryKey: ['retornos', 'inicio', clinicaId],
  queryFn: () => retornosRepo.resumoInicio(clinicaId, hojeLocal().slice(0, 7)),
});

export const consultaAniversarios = (clinicaId: string) => {
  const hoje = hojeLocal();
  return {
    queryKey: ['aniversarios', 'inicio', clinicaId, hoje],
    queryFn: () => aniversariosRepo.daSemana(clinicaId, hoje, somarDias(hoje, 6)),
  };
};

export const consultaOrcamentos = (clinicaId: string) => ({
  queryKey: ['orcamentos', 'inicio', clinicaId],
  queryFn: async () => resumoAbertos(await orcamentosRepo.abertos(clinicaId), hojeLocal()),
});

export const consultaInsumos = (clinicaId: string) => ({
  queryKey: ['insumos', 'lista', clinicaId],
  queryFn: () => insumosRepo.listar(clinicaId),
});
