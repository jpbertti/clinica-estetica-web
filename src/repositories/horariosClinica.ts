import { supabase } from '@/lib/supabase';
import { AppError, unwrap } from '@/lib/appError';
import type { Tables } from '@/types/database';

export type HorarioClinica = Tables<'horarios_clinica'>;
export type BloqueioClinica = Tables<'bloqueios_agenda'>;

/** Um dia da semana a salvar: com id atualiza a linha, sem id cria. */
export interface HorarioDiaInput {
  id?: string;
  diaSemana: number;
  horaInicio: string;
  horaFim: string;
  fechado: boolean;
}

export interface BloqueioClinicaInput {
  data: string;
  diaTodo: boolean;
  horaInicio: string | null;
  horaFim: string | null;
  motivo: string;
  usuarioId: string | null;
}

/** Horário de funcionamento e bloqueios da clínica inteira (sem profissional). */
export const horariosClinicaRepo = {
  /** Linhas de horário da clínica, por dia da semana. */
  async listarHorarios(clinicaId: string): Promise<HorarioClinica[]> {
    return unwrap(
      supabase.from('horarios_clinica').select('*').eq('clinica_id', clinicaId).order('dia_semana')
    );
  },

  /** Bloqueios da clínica de `desde` em diante — os passados não mudam mais nada na agenda. */
  async listarBloqueiosFuturos(clinicaId: string, desde: string): Promise<BloqueioClinica[]> {
    return unwrap(
      supabase
        .from('bloqueios_agenda')
        .select('*')
        .eq('clinica_id', clinicaId)
        .is('profissional_id', null)
        .gte('data', desde)
        .order('data', { ascending: true })
    );
  },

  /** Salva os dias em paralelo; se algum falhar, lança o primeiro erro. */
  async salvarHorarios(clinicaId: string, dias: HorarioDiaInput[]): Promise<void> {
    const resultados = await Promise.all(
      dias.map((d) => {
        const campos = { hora_inicio: d.horaInicio, hora_fim: d.horaFim, fechado: d.fechado };
        return d.id
          ? supabase.from('horarios_clinica').update(campos).eq('id', d.id)
          : supabase.from('horarios_clinica').insert({ clinica_id: clinicaId, dia_semana: d.diaSemana, ...campos });
      })
    );
    const falha = resultados.find((r) => r.error);
    if (falha?.error) throw AppError.de(falha.error);
  },

  /** Cria um bloqueio que vale para a clínica toda. */
  async criarBloqueio(clinicaId: string, b: BloqueioClinicaInput): Promise<void> {
    await unwrap(
      supabase.from('bloqueios_agenda').insert({
        clinica_id: clinicaId,
        data: b.data,
        dia_todo: b.diaTodo,
        hora_inicio: b.horaInicio,
        hora_fim: b.horaFim,
        motivo: b.motivo,
        profissional_id: null,
        usuario_id: b.usuarioId,
      })
    );
  },

  async removerBloqueio(id: string): Promise<void> {
    await unwrap(supabase.from('bloqueios_agenda').delete().eq('id', id));
  },
};
