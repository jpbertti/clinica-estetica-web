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

export function scriptPreCarregar(urlResto: string): string {
  return [
    `var leves = ${JSON.stringify(ROTAS_LEVES)};`,
    `var rota = location.pathname.replace(/\\/+$/, '') || '/';`,
    'if (leves.indexOf(rota) < 0) {',
    "  var link = document.createElement('link');",
    "  link.rel = 'modulepreload';",
    "  link.crossOrigin = '';",
    `  link.href = ${JSON.stringify(urlResto)};`,
    '  document.head.appendChild(link);',
    '}',
    '',
  ].join('\n');
}
