/**
 * Exporta dados tabulares para CSV e dispara o download — sem dependências.
 * Usa `;` como separador (padrão pt-BR no Excel) e prefixo BOM para o Excel
 * reconhecer UTF-8 (acentos).
 */
export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): void {
  const escape = (v: string | number | null | undefined): string => {
    let s = v == null ? '' : String(v);
    // Texto que a planilha leria como fórmula (ex.: nome de cliente começando com "=")
    // vai com apóstrofo, para abrir como texto. Número negativo continua número.
    if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d.,]+%?$/.test(s)) s = `'${s}`;
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers, ...rows].map((row) => row.map(escape).join(';'));
  const csv = '﻿' + lines.join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Formata um número como string decimal pt-BR (vírgula) para CSV de moeda. */
export function csvMoney(value: number): string {
  return (value ?? 0).toFixed(2).replace('.', ',');
}
