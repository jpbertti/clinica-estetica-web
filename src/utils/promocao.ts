// Prazo da promoção (serviço, pacote e produto): a tela trabalha com o dia
// ("2026-12-31") e o banco guarda o instante. O último dia vale inteiro, no
// horário de São Paulo; só a data viraria meia-noite UTC, 21h do dia anterior (T-14).
const SO_DATA = /^\d{4}-\d{2}-\d{2}$/;

type Data = string | null | undefined;

/** Começo do primeiro dia. Data com hora, null e undefined passam como vieram. */
export const inicioDaPromocao = <T extends Data>(dia: T): T | string =>
  dia && SO_DATA.test(dia) ? `${dia}T00:00:00-03:00` : dia;

/** Fim do último dia. */
export const fimDaPromocao = <T extends Data>(dia: T): T | string =>
  dia && SO_DATA.test(dia) ? `${dia}T23:59:59-03:00` : dia;

/** O dia ("AAAA-MM-DD") em São Paulo, para o campo de data do formulário. */
export const diaDaPromocao = (instante: Data): string => {
  if (!instante || SO_DATA.test(instante)) return instante ?? '';
  return new Date(instante).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
};
