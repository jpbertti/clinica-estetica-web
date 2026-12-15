/**
 * Script que o build põe no <head> (async, arquivo próprio em /assets, dentro
 * da CSP): fora das telas leves, começa a baixar o resto do pt-BR junto com o
 * resto do JavaScript. Sem ele, o download só começava depois que o app inteiro
 * rodava, e /clinicas ficava 0,8 s mais lento (auditoria 12/12, 10.25).
 * É um <link rel="modulepreload"> da mesma URL que o `textosCompletos`
 * (src/i18n/index.ts) importa: o arquivo baixa uma vez. Se falhar, nada quebra:
 * o app pede de novo e mostra o erro.
 * Quem gera o arquivo é o plugin `textosNaFrente` do vite.config.ts.
 */
import { ROTAS_LEVES } from './rotasLeves';

/**
 * `paginas`: arquivos a pedir já na abertura, por rota; a chave '*' vale para
 * as rotas sem entrada própria (auditoria 12/12, 10.26). Na landing: o JS e o
 * CSS dela. Nas outras: a sessão, os guardas e os layouts, que saíram da
 * entrada para a landing não baixar o Supabase. JS vira modulepreload; CSS vira stylesheet.
 */
export function scriptPreCarregar(urlResto: string, paginas: Record<string, string[]> = {}): string {
  return [
    `var leves = ${JSON.stringify(ROTAS_LEVES)};`,
    `var paginas = ${JSON.stringify(paginas)};`,
    `var rota = location.pathname.replace(/\\/+$/, '') || '/';`,
    'function pedir(rel, href) {',
    "  var link = document.createElement('link');",
    '  link.rel = rel;',
    "  if (rel === 'modulepreload') link.crossOrigin = '';",
    '  link.href = href;',
    '  document.head.appendChild(link);',
    '}',
    `if (leves.indexOf(rota) < 0) pedir('modulepreload', ${JSON.stringify(urlResto)});`,
    "(paginas[rota] || paginas['*'] || []).forEach(function (href) {",
    "  pedir(/\\.css$/.test(href) ? 'stylesheet' : 'modulepreload', href);",
    '});',
    '',
  ].join('\n');
}
