import type { OnboardingStatus } from '@/repositories/onboarding';

/** Endereço público da clínica, o que ela divulga para as clientes. */
export const linkDaPagina = (origem: string, slug: string) => `${origem}/c/${encodeURIComponent(slug)}`;

export type Falta = 'servico' | 'equipe' | 'ligar' | 'horario';

/** O que ainda impede a cliente de reservar, na ordem em que se resolve. */
export function oQueFalta(s: OnboardingStatus): Falta[] {
  const falta: Falta[] = [];
  if (!s.temServico) falta.push('servico');
  if (!s.temProfissional) falta.push('equipe');
  if (s.temServico && s.temProfissional && !s.temServicoLigado) falta.push('ligar');
  if (!s.temHorario) falta.push('horario');
  return falta;
}
