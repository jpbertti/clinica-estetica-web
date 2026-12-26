import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/stores/auth';

/**
 * Estado de configurações da clínica ATIVA (1 linha de `configuracoes_clinica`).
 *
 * Modo multi-clínica: o caller é responsável por chamar `loadConfig(clinicaId)`
 * sempre que a clínica ativa muda — pelo cliente (via `clinicSelection.id`),
 * pelo admin/profissional (via `auth.clinicaAtivaId`) ou pelo super-admin
 * quando estiver inspecionando uma clínica específica.
 */
/** Comodidades exibidas na vitrine (chaves fixas). */
export type Comodidades = {
  wifi?: boolean;
  estacionamento?: boolean;
  /** Quando o estacionamento é ativo: true = pago, false/undefined = gratuito. */
  estacionamento_pago?: boolean;
  acessibilidade?: boolean;
  atendimento_crianca?: boolean;
};

/** Formas de pagamento aceitas e exibidas na vitrine. */
export type FormasPagamento = {
  pix?: boolean;
  debito?: boolean;
  credito?: boolean;
  dinheiro?: boolean;
};

/** Rede social exibida na vitrine. `handle` sem o '@'. */
export interface RedeSocial {
  rede: string;
  handle: string;
}

export interface ClinicConfigState {
  /** PK da linha em `configuracoes_clinica` (UUID). */
  id: string | null;
  /** FK para `clinicas.id`. */
  clinicaId: string | null;
  nomeComercial: string;
  endereco: string | null;
  cep: string | null;
  rua: string | null;
  numero: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  sobre: string | null;
  comodidades: Comodidades;
  formasPagamento: FormasPagamento;
  redesSociais: RedeSocial[];
  telefoneFixo: string | null;
  telefoneFixoAtivo: boolean;
  whatsapp: string | null;
  emailContato: string | null;
  descricao: string | null;
  logoUrl: string | null;
  taxaDebito: number;
  taxaCredito: number;
  taxaCreditoParcelado: number;
  taxaPix: number;
  descontoMaximoPercentual: number;
  /** Antecedência mínima (h) para o cliente cancelar/reagendar pelo app. 0 = até o horário. */
  prazoCancelamentoHoras: number;
}

interface AppConfigState extends ClinicConfigState {
  /** Só depois de ler do banco. Tela que edita e salva espera por ele. */
  loaded: boolean;
  /** Última leitura falhou: o que está aqui é o de antes (ou os padrões), e não o do banco. */
  falha: unknown;
  /** Carrega configuração da clínica indicada. Se `null`, reseta. */
  loadConfig: (clinicaId: string | null) => Promise<void>;
  /** Reset completo (logout, troca de cliente, etc.). */
  reset: () => void;
}

const DEFAULT_CONFIG: ClinicConfigState = {
  id: null,
  clinicaId: null,
  nomeComercial: '',
  endereco: null,
  cep: null,
  rua: null,
  numero: null,
  bairro: null,
  cidade: null,
  uf: null,
  sobre: null,
  comodidades: {},
  formasPagamento: {},
  redesSociais: [],
  telefoneFixo: null,
  telefoneFixoAtivo: true,
  whatsapp: null,
  emailContato: null,
  descricao: null,
  logoUrl: null,
  taxaDebito: 0,
  taxaCredito: 0,
  taxaCreditoParcelado: 0,
  taxaPix: 0,
  descontoMaximoPercentual: 100,
  prazoCancelamentoHoras: 24,
};

export const useAppConfig = create<AppConfigState>((set, get) => ({
  ...DEFAULT_CONFIG,
  loaded: false,
  falha: null,

  loadConfig: async (clinicaId) => {
    if (!clinicaId) {
      set({ ...DEFAULT_CONFIG, loaded: true, falha: null });
      return;
    }
    // Taxas e desconto máximo não são públicos: vêm da RPC config_financeira
    // (só membros da clínica; para os demais volta vazio e ficam os padrões).
    // Sem login nem chama: a RPC recusa o visitante (401 no console).
    const logado = useAuth.getState().isAuthenticated;
    const [{ data, error }, { data: finRows, error: erroFin }] = await Promise.all([
      supabase
        .from('configuracoes_clinica')
        .select(
          `id, clinica_id, nome_comercial, endereco, cep, rua, numero, bairro, cidade, uf, sobre,
           comodidades, formas_pagamento, redes_sociais, telefone_fixo, telefone_fixo_ativo,
           whatsapp, email_contato, logo_url, descricao, prazo_cancelamento_horas`,
        )
        .eq('clinica_id', clinicaId)
        .maybeSingle(),
      logado
        ? supabase.rpc('config_financeira', { p_clinica: clinicaId }).then(
            (r) => r,
            (e: unknown) => ({ data: null, error: e }),
          )
        : Promise.resolve({ data: null, error: null }),
    ]);
    const fin: Partial<NonNullable<typeof finRows>[number]> = (Array.isArray(finRows) ? finRows[0] : finRows) ?? {};
    if (error) {
      const manter = get().clinicaId === clinicaId ? {} : DEFAULT_CONFIG;
      set({ ...manter, clinicaId, loaded: false, falha: error });
      return;
    }
    if (!data) {
      // Não há linha de config para esta clínica — usa defaults mas preserva o id.
      set({ ...DEFAULT_CONFIG, clinicaId, loaded: true, falha: null });
      return;
    }
    set({
      id: data.id ?? null,
      clinicaId: data.clinica_id ?? clinicaId,
      nomeComercial: data.nome_comercial ?? DEFAULT_CONFIG.nomeComercial,
      endereco: data.endereco,
      cep: data.cep ?? null,
      rua: data.rua ?? null,
      numero: data.numero ?? null,
      bairro: data.bairro ?? null,
      cidade: data.cidade ?? null,
      uf: data.uf ?? null,
      sobre: data.sobre ?? null,
      comodidades: ((data.comodidades ?? {}) as Comodidades),
      formasPagamento: ((data.formas_pagamento ?? {}) as FormasPagamento),
      redesSociais: Array.isArray(data.redes_sociais) ? (data.redes_sociais as unknown as RedeSocial[]) : [],
      telefoneFixo: data.telefone_fixo,
      telefoneFixoAtivo: data.telefone_fixo_ativo ?? true,
      whatsapp: data.whatsapp,
      emailContato: data.email_contato,
      descricao: data.descricao,
      logoUrl: data.logo_url,
      taxaDebito: Number(fin.taxa_debito ?? 0),
      taxaCredito: Number(fin.taxa_credito ?? 0),
      taxaCreditoParcelado: Number(fin.taxa_credito_parcelado ?? 0),
      taxaPix: Number(fin.taxa_pix ?? 0),
      descontoMaximoPercentual: Number(fin.desconto_maximo_percentual ?? 100),
      prazoCancelamentoHoras: Number(data.prazo_cancelamento_horas ?? 24),
      // Sem as taxas, a tela de taxas mostraria (e salvaria) zeros.
      loaded: !erroFin,
      falha: erroFin ?? null,
    });
  },

  reset: () => set({ ...DEFAULT_CONFIG, loaded: false, falha: null }),
}));

// A internet voltou: lê de novo o que tinha falhado.
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    const { falha, clinicaId, loadConfig } = useAppConfig.getState();
    if (falha && clinicaId) void loadConfig(clinicaId);
  });
}
