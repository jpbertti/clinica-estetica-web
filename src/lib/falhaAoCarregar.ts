import { AppError } from './appError';
import { tipoDoErro } from './errors';

/**
 * A leitura que enche a tela falhou (T-19 e T-07). Mostrar a tela sem os dados
 * enganava: "o caixa está fechado", "0 atendimentos". Quem lança este erro
 * entrega a tela ao `LimiteDaPagina`, que mostra o motivo e "Tentar de novo".
 */
export class FalhaAoCarregar extends Error {
  constructor(causa: unknown) {
    super(causa instanceof Error ? causa.message : 'Falha ao carregar', { cause: causa });
    this.name = 'FalhaAoCarregar';
  }
}

/** O pedaço da tela (chunk) não baixou: sem internet ou versão nova no ar. */
const ehFalhaDePedaco = (e: unknown) =>
  e instanceof Error &&
  /dynamically imported module|importing a module script failed|unable to preload css|não foi possível baixar os textos/i.test(e.message);

/** Erro do Supabase que veio sem passar pelo `unwrap`: tem código ou status. */
const ehDoSupabase = (e: unknown) => typeof e === 'object' && e !== null && 'message' in e && ('code' in e || 'status' in e);

/** Erro de leitura ou de rede, e não um defeito da tela. */
export const ehFalhaAoCarregar = (e: unknown) =>
  e instanceof FalhaAoCarregar || e instanceof AppError || ehDoSupabase(e) || ehFalhaDePedaco(e) || tipoDoErro(e) === 'offline';

/** Foi a conexão da pessoa (e não o servidor)? */
export function semConexao(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return tipoDoErro(e instanceof FalhaAoCarregar ? e.cause : e) === 'offline';
}

/**
 * Regra das consultas: sem dado nenhum para mostrar, a falha vai para o
 * `LimiteDaPagina`. Com dado antigo na mão, a tela continua com ele. Falta de
 * permissão não é falha de leitura: a parte sem acesso só não aparece.
 */
export const mostrarFalha = (erro: unknown, consulta: { state: { data: unknown } }) =>
  consulta.state.data === undefined && tipoDoErro(erro) !== 'permissao';

/** Consulta de apoio (cartão, contagem, selo): se falhar, a tela segue sem ela. */
export const DE_APOIO = { throwOnError: false } as const;

/** Lista de uma parte da tela: sem permissão ela fica vazia; qualquer outra falha segue como falha. */
export const vazioSemPermissao = (e: unknown): [] => {
  if (tipoDoErro(e) === 'permissao') return [];
  throw e;
};
