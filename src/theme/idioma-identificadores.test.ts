import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// 7.10: identificadores em português (regra no README). Os nomes que a
// auditoria citou foram trocados; esta guarda impede que voltem.
// Chaves de i18n ('adminRelatorios.sum.totalRevenue') ficam de fora: elas mudam na 7.11.

const SRC = join(__dirname, '..');

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return arquivos(caminho);
    return /\.(ts|tsx)$/.test(nome) ? [caminho] : [];
  });
}

// Funções de utils/format.ts: barra a chamada ou o import, não o texto
// (`currency: 'BRL'` do Intl e a classe `capitalize` do Tailwind continuam).
const FUNCOES_ANTIGAS = [
  'currency', 'dateBR', 'dateTimeBR', 'timeBR', 'phoneMask', 'cepMask', 'cpfMask',
  'cnpjMask', 'isValidCpf', 'currencyMaskFromCents', 'currencyInputToCents',
  'capitalize', 'humanizeKey', 'humanizeValue',
];

// Campos dos relatórios (repositories/reports.ts).
const CAMPOS_ANTIGOS = [
  'totalRevenue', 'totalGrossRevenue', 'totalDiscounts', 'totalAppointments',
  'averageTicket', 'previousPeriodRevenue', 'revenueGrowth', 'revenueByDay',
  'revenueByService', 'revenueByPaymentMethod', 'revenueByConvenio',
  'revenueByProfessional', 'revenueByOrigin', 'grossByDay', 'grossByService',
  'grossByPaymentMethod', 'grossByConvenio', 'appointmentsByDay', 'noShowRate',
  'cancelRate', 'hourlyData', 'dailyData', 'commissionByProfessional',
  'totalCommission', 'newPatientsByDay', 'newPatients', 'recurringCount',
  'retentionRate', 'totalPatients',
];

const reFuncao = new RegExp(`\\b(${FUNCOES_ANTIGAS.join('|')})\\b(?=\\s*[(,}])`);
// Campo seguido de aspas é o fim de uma chave de i18n: fica para a 7.11.
const reCampo = new RegExp(`\\b(${CAMPOS_ANTIGOS.join('|')})\\b(?!['"])`);

describe('idioma dos identificadores', () => {
  const lista = arquivos(SRC).filter((a) => !a.endsWith('idioma-identificadores.test.ts'));

  it('nomes antigos de utils/format não voltam', () => {
    const achados = lista.flatMap((a) =>
      readFileSync(a, 'utf8').split('\n')
        .map((linha, i) => (reFuncao.test(linha) ? `${relative(SRC, a)}:${i + 1}: ${linha.trim()}` : null))
        .filter((x): x is string => x !== null));
    expect(achados).toEqual([]);
  });

  it('campos antigos dos relatórios não voltam', () => {
    const achados = lista.flatMap((a) =>
      readFileSync(a, 'utf8').split('\n')
        .map((linha, i) => (reCampo.test(linha) ? `${relative(SRC, a)}:${i + 1}: ${linha.trim()}` : null))
        .filter((x): x is string => x !== null));
    expect(achados).toEqual([]);
  });
});
