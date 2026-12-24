// Atividades recentes: cada tipo com o ícone ilustrado combinado com o usuário (DESIGN.md › Ícones ilustrados).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ActivityTypeIcon } from './ActivityTypeIcon';

const RAIZ = path.resolve(__dirname, '../../..');

const icone = (tipo: string) =>
  render(<ActivityTypeIcon tipo={tipo} />).container.querySelector('[data-icone-sistema]')?.getAttribute('data-icone-sistema') ?? null;

describe('ActivityTypeIcon', () => {
  it.each([
    ['agendamento', 'calendario'],
    ['confirmacao', 'calendario-confirmado'],
    ['cancelamento', 'calendario-cancelado'],
    ['reagendamento', 'calendario-reagendamento'],
    ['status_change', 'calendario-horario'],
    ['mudanca_status', 'calendario-horario'],
    ['edicao', 'lapis'],
    ['pagamento', 'venda'],
    ['venda', 'venda'],
    ['configuracao', 'configuracao2'],
    ['avaliacao', 'brilho'],
    ['caixa', 'caixa-registradora'],
    ['profissional', 'vazio-profissionais'],
    ['qualquer_outro', 'calendario'],
  ])('%s → %s', (tipo, nome) => {
    expect(icone(tipo)).toBe(nome);
  });

  it('cliente fica com o ícone de traço até chegar o desenho "cliente"', () => {
    const { container } = render(<ActivityTypeIcon tipo="cliente" />);
    expect(container.querySelector('[data-icone-sistema]')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('a central de atividades e a lista do painel usam a mesma peça (sem ícones de traço próprios)', () => {
    const central = readFileSync(path.join(RAIZ, 'src/components/common/AtividadesScreen.tsx'), 'utf8');
    expect(central).not.toMatch(/function listIcon|function detailIcon/);
    expect(central.match(/<ActivityTypeIcon /g)?.length).toBe(2);
    const linha = readFileSync(path.join(RAIZ, 'src/components/common/ActivityRow.tsx'), 'utf8');
    expect(linha).toMatch(/h-10 w-10/);
  });
});
