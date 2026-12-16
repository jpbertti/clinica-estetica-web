// Log de acesso ao prontuário (LGPD, fase 4, item 4.3). Mudanças já entram no
// log por trigger; a leitura é avisada daqui. O banco confere de qual clínica
// e cliente é cada id e se quem chama é da equipe, e ignora o próprio cliente.
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';
import { captureError } from '@/lib/monitoring';

export type RecursoProntuario = 'ficha' | 'termo' | 'fotos' | 'evolucao';
export type AcaoProntuario = 'ver' | 'criar' | 'editar' | 'excluir' | 'adendo';

export interface AcessoProntuario {
  criadoEm: string;
  usuarioId: string | null;
  usuarioNome: string | null;
  recurso: RecursoProntuario;
  recursoId: string | null;
  acao: AcaoProntuario;
}

export const auditoriaAcessoRepo = {
  /** Avisa que estes registros foram abertos. Nunca atrapalha a tela. */
  async registrarLeitura(recurso: RecursoProntuario, ids: Array<string | null | undefined>): Promise<void> {
    const validos = [...new Set(ids.filter((x): x is string => !!x))].slice(0, 200);
    if (!validos.length) return;
    try {
      await supabase.rpc('registrar_acesso_prontuario', { p_recurso: recurso, p_ids: validos });
    } catch (e) {
      // O log não pode impedir o atendimento: segue, mas fica registrado.
      captureError(e, { onde: 'lgpd.registrarAcessoProntuario' });
    }
  },

  /** Quem acessou o prontuário do cliente (só o admin da clínica). */
  async listar(clinicaId: string, clienteId: string, limite = 100): Promise<AcessoProntuario[]> {
    const data = await unwrap(supabase.rpc('listar_acessos_prontuario', {
      p_clinica: clinicaId,
      p_cliente: clienteId,
      p_limite: limite,
    }));
    return (data ?? []).map((r) => ({
      criadoEm: r.criado_em,
      usuarioId: r.usuario_id ?? null,
      usuarioNome: r.usuario_nome ?? null,
      recurso: r.recurso as RecursoProntuario,
      recursoId: r.recurso_id ?? null,
      acao: r.acao as AcaoProntuario,
    }));
  },
};
