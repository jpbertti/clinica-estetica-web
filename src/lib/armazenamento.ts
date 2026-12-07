/**
 * `localStorage` e `sessionStorage` que não lançam (item 7.5). Em aba anônima do
 * Safari, com cookies bloqueados ou com a cota cheia, o navegador lança ao ler ou
 * gravar. Aqui isso é esperado e não é erro: ler devolve `null` e gravar/apagar
 * devolvem `false`; a tela segue sem lembrar.
 */
type Area = 'local' | 'sessao';

const area = (a: Area): Storage => (a === 'local' ? window.localStorage : window.sessionStorage);

function ler(a: Area, chave: string): string | null {
  try {
    return area(a).getItem(chave);
  } catch {
    return null;
  }
}

function gravar(a: Area, chave: string, valor: string): boolean {
  try {
    area(a).setItem(chave, valor);
    return true;
  } catch {
    return false;
  }
}

function apagar(a: Area, chave: string): boolean {
  try {
    area(a).removeItem(chave);
    return true;
  } catch {
    return false;
  }
}

export const lerLocal = (chave: string) => ler('local', chave);
/** Grava; devolve `false` quando o navegador não deixa. */
export const gravarLocal = (chave: string, valor: string) => gravar('local', chave, valor);
/** Apaga; devolve `false` quando o navegador não deixa. */
export const apagarLocal = (chave: string) => apagar('local', chave);

export const lerSessao = (chave: string) => ler('sessao', chave);
export const gravarSessao = (chave: string, valor: string) => gravar('sessao', chave, valor);
export const apagarSessao = (chave: string) => apagar('sessao', chave);
