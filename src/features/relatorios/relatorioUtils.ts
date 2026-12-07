/** Utilitários do molde de relatório (fora do arquivo de componentes, por causa do fast refresh). */

/** Rótulos curtos dos dias da semana (0 = domingo), localizados, em caixa de frase e sem ponto ("Seg"). */
export function weekdayShortLabels(lang: string) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(2023, 0, i + 1).toLocaleDateString(lang, { weekday: 'short' }).replace(/\.$/, '');
    return d.charAt(0).toUpperCase() + d.slice(1);
  });
}

/** "2026-11-19" vira "19/11". */
export function shortDate(iso: string) {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}
