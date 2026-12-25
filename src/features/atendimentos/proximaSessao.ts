import type { AppointmentModel, PacoteTemplateModel } from '@/types/models';

export interface ProximaSessao {
  serviceId?: string;
  serviceName?: string;
  sessaoNumero: number;
  /** Primeiro dia que pode (AAAA-MM-DD): o seguinte ao da sessão anterior. */
  aPartirDe?: string;
  sessaoAnteriorEm?: string;
}

/** O dia depois de uma data, em AAAA-MM-DD no horário local. */
export function diaSeguinteDe(dataHora: string): string {
  const d = new Date(dataHora);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * A primeira sessão do pacote ainda sem horário, na ordem dos serviços.
 * Sessão cancelada fica livre de novo. Null quando todas já foram marcadas.
 */
export function proximaSessao(
  pacote: Pick<PacoteTemplateModel, 'servicos' | 'quantidadeSessoes'>,
  sessoes: Pick<AppointmentModel, 'sessaoNumero' | 'servicoId' | 'status' | 'dataHora'>[],
): ProximaSessao | null {
  const servicos = pacote.servicos?.length ? pacote.servicos : [null];
  for (const s of servicos) {
    const marcada = (n: number) =>
      sessoes.find((a) => a.sessaoNumero === n && a.status !== 'cancelado' && (!s || a.servicoId === s.servicoId));
    const total = s ? s.quantidade : pacote.quantidadeSessoes;
    for (let n = 1; n <= total; n++) {
      if (marcada(n)) continue;
      const anterior = marcada(n - 1);
      return {
        serviceId: s?.servicoId,
        serviceName: s?.nome,
        sessaoNumero: n,
        aPartirDe: anterior ? diaSeguinteDe(anterior.dataHora) : undefined,
        sessaoAnteriorEm: anterior?.dataHora,
      };
    }
  }
  return null;
}
