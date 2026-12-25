import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';
import type { TablesInsert, TablesUpdate } from '@/types/database';

/** Dados de contato da clínica mostrados ao cliente (detalhes do agendamento, avisos). */
export interface ClinicaInfoPublica {
  nome_comercial: string | null;
  endereco: string | null;
  telefone_fixo: string | null;
  whatsapp: string | null;
  cidade: string | null;
  uf: string | null;
  logo_url: string | null;
}

/** Escrita e leituras pontuais de `configuracoes_clinica`. A carga completa fica no store `appConfig`. */
export const configuracoesRepo = {
  /** Cria a linha de configurações da clínica (primeiro salvamento). */
  async criar(payload: TablesInsert<'configuracoes_clinica'>): Promise<void> {
    await unwrap(supabase.from('configuracoes_clinica').insert(payload));
  },

  /** Atualiza a linha de configurações pelo id. */
  async atualizar(id: string, payload: TablesUpdate<'configuracoes_clinica'>): Promise<void> {
    await unwrap(supabase.from('configuracoes_clinica').update(payload).eq('id', id));
  },

  /**
   * Sincroniza o endereço na tabela `clinicas` (lista/seleção de clínicas) via RPC:
   * o admin não pode escrever em `clinicas` direto (RLS).
   */
  async atualizarEnderecoClinica(
    clinicaId: string,
    endereco: { endereco: string; cidade: string; uf: string }
  ): Promise<void> {
    await unwrap(
      supabase.rpc('update_clinic_address', {
        p_clinica: clinicaId,
        p_endereco: endereco.endereco,
        p_cidade: endereco.cidade,
        p_uf: endereco.uf,
      })
    );
  },

  /** Nome, endereço e telefones da clínica — null se ainda não configurada. */
  async infoPublica(clinicaId: string): Promise<ClinicaInfoPublica | null> {
    return unwrap(
      supabase
        .from('configuracoes_clinica')
        .select('nome_comercial, endereco, telefone_fixo, whatsapp, cidade, uf, logo_url')
        .eq('clinica_id', clinicaId)
        .maybeSingle()
    );
  },
};
