import { useQuery } from '@tanstack/react-query';
import { subscriptionsRepo, type TrocaPlanoPendente } from '@/repositories/subscriptions';
import type {
  AssinaturaFaturaModel,
  AssinaturaModel,
  CicloCobranca,
  PlanoModel,
  PlanoPrecoCicloModel,
} from '@/types/models';
import type { CupomValidacao } from '@/repositories/coupons';
import { ATUALIZA_SOZINHA } from '@/lib/queryClient';

export const CICLOS: CicloCobranca[] = ['mensal', 'semestral', 'anual'];
export const MESES: Record<CicloCobranca, number> = { mensal: 1, semestral: 6, anual: 12 };

export type DadosAssinatura = {
  assinatura: AssinaturaModel | null;
  planos: PlanoModel[];
  precos: PlanoPrecoCicloModel[];
  faturas: AssinaturaFaturaModel[];
  /** Troca de plano aguardando pagamento ou data (Fase 1, item 1.5). */
  trocaPendente: TrocaPlanoPendente | null;
};

/** Tudo o que as telas de assinatura usam, numa consulta só (cache compartilhado). */
export function useAssinatura(clinicaId: string | null) {
  return useQuery({
    ...ATUALIZA_SOZINHA,
    queryKey: ['admin', 'assinatura', clinicaId],
    enabled: !!clinicaId,
    queryFn: async (): Promise<DadosAssinatura> => {
      const id = clinicaId as string;
      const [assinatura, planos, precos, faturas, trocaPendente] = await Promise.all([
        subscriptionsRepo.getByClinica(id),
        subscriptionsRepo.listAtivos(),
        subscriptionsRepo.listPrecosCiclo(),
        subscriptionsRepo.listFaturas(id).catch(() => [] as AssinaturaFaturaModel[]),
        subscriptionsRepo.getTrocaPendente(id).catch(() => null),
      ]);
      return { assinatura, planos, precos, faturas, trocaPendente };
    },
  });
}

export const precoDe = (precos: PlanoPrecoCicloModel[], planoId: string, ciclo: CicloCobranca) =>
  precos.find((p) => p.planoId === planoId && p.ciclo === ciclo) ?? null;

export const totalCiclo = (mensal: number, ciclo: CicloCobranca) => Math.round(mensal * MESES[ciclo] * 100) / 100;

export const onlyDigits = (s: string) => s.replace(/\D/g, '');

export const cpfCnpjMask = (v: string) => {
  const d = onlyDigits(v).slice(0, 14);
  return d.length <= 11
    ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, '$1.$2.$3-$4').replace(/[.-]$/, '')
    : d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2})/, '$1.$2.$3/$4-$5').replace(/[./-]$/, '');
};

/** Data curta: 12 de dez. de 2026 (pt) / Dec 12, 2026 (en). */
export const fmtData = (iso: string | null, lang = 'pt-BR') =>
  iso ? new Date(iso).toLocaleDateString(lang, { day: '2-digit', month: 'short', year: 'numeric' }) : '';

const BANDEIRAS: Record<string, string> = {
  VISA: 'Visa', MASTERCARD: 'Mastercard', ELO: 'Elo', AMEX: 'Amex', AMERICAN_EXPRESS: 'Amex',
  DINERS: 'Diners', HIPERCARD: 'Hipercard', DISCOVER: 'Discover', JCB: 'JCB',
};
export const bandeira = (b: string | null, fallback: string) => {
  if (!b || b.toUpperCase() === 'UNKNOWN') return fallback;
  return BANDEIRAS[b.toUpperCase()] ?? b.charAt(0).toUpperCase() + b.slice(1).toLowerCase();
};

/** Fatura que pede ação: a vencida primeiro, depois a pendente mais próxima. */
export function faturaEmAberto(faturas: AssinaturaFaturaModel[]): AssinaturaFaturaModel | null {
  const vencida = faturas.find((f) => f.status === 'vencido');
  if (vencida) return vencida;
  const pendentes = faturas
    .filter((f) => f.status === 'pendente')
    .sort((a, b) => (a.vencimento ?? a.criadoEm).localeCompare(b.vencimento ?? b.criadoEm));
  return pendentes[0] ?? null;
}

export const diasAte = (iso: string | null) =>
  iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000)) : 0;

export const cpfCnpjValido = (v: string) => [11, 14].includes(onlyDigits(v).length);

/**
 * Trocar o cartão da assinatura (item 2.14): o Asaas não tem página só para
 * isso. A troca é pagar a próxima fatura em aberto com o cartão novo; o Asaas
 * passa a cobrar esse cartão. Sem fatura em aberto, não há o que abrir ainda.
 */
export function faturaParaTrocarCartao(faturas: AssinaturaFaturaModel[]): AssinaturaFaturaModel | null {
  const aberta = faturaEmAberto(faturas);
  return aberta?.urlFatura ? aberta : null;
}

/**
 * O que fazer com o cupom ao clicar em Assinar (item 2.18): validar o que foi
 * digitado e não aplicado, seguir, ou parar porque o cupom foi recusado (não
 * assina sem o desconto que a pessoa esperava).
 */
export function cupomAntesDeAssinar(
  digitado: string,
  info: CupomValidacao | null,
): 'seguir' | 'validar' | 'parar' {
  if (!digitado.trim()) return 'seguir';
  if (!info) return 'validar';
  return info.ok ? 'seguir' : 'parar';
}

