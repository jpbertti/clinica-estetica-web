// Concluir e marcar falta só valem a partir do dia do atendimento (T-27). O banco
// tem a mesma regra (fn_regras_status_agendamento); aqui a tela avisa antes.

/** O atendimento é de um dia que ainda não chegou? */
export function ehDiaFuturo(dataHora: string, agora = new Date()): boolean {
  const dia = new Date(dataHora);
  dia.setHours(0, 0, 0, 0);
  const hoje = new Date(agora);
  hoje.setHours(0, 0, 0, 0);
  return dia > hoje;
}

/** Esta mudança de status precisa esperar o dia do atendimento? */
export function esperaODia(novo: string, dataHora: string, agora = new Date()): boolean {
  return (novo === 'concluido' || novo === 'no_show' || novo === 'ausente') && ehDiaFuturo(dataHora, agora);
}
