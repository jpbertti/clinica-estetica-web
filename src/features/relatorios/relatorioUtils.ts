/** Utilitários do molde de relatório (fora do arquivo de componentes, por causa do fast refresh). */

/** Rótulos curtos dos dias da semana (0 = domingo), localizados e em maiúsculas. */
export function weekdayShortLabels(lang: string) {
  return Array.from({ length: 7 }, (_, i) =>
    new Date(2023, 0, i + 1).toLocaleDateString(lang, { weekday: 'short' }).toUpperCase(),
  );
}

/** "2026-11-19" vira "19/11". */
export function shortDate(iso: string) {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}
