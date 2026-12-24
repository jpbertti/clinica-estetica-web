// Atividades recentes: cada tipo com o ícone ilustrado combinado com o usuário (DESIGN.md › Ícones ilustrados).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ActivityTypeIcon } from './ActivityTypeIcon';

const RAIZ = path.resolve(__dirname, '../../..');

const icone = (tipo: string, metadata?: Record<string, unknown> | null) =>
  render(<ActivityTypeIcon tipo={tipo} metadata={metadata} />).container.querySelector('[data-icone-sistema]')?.getAttribute('data-icone-sistema') ?? null;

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
    ['cliente', 'user'],
    ['qualquer_outro', 'calendario'],
  ])('%s → %s', (tipo, nome) => {
    expect(icone(tipo)).toBe(nome);
  });

  it('agendamento cancelado (o banco grava como mudança de status) usa calendario-cancelado', () => {
    const cancelou = { changes: [{ field: 'status', old: 'confirmado', new: 'cancelado' }] };
    expect(icone('mudanca_status', cancelou)).toBe('calendario-cancelado');
    expect(icone('status_change', cancelou)).toBe('calendario-cancelado');
    const concluiu = { changes: [{ field: 'status', old: 'confirmado', new: 'concluido' }] };
    expect(icone('mudanca_status', concluiu)).toBe('calendario-horario');
    expect(icone('mudanca_status', null)).toBe('calendario-horario');
  });

  it('nenhum tipo de atividade fica de traço', () => {
    const { container } = render(<ActivityTypeIcon tipo="cliente" />);
    expect(container.querySelector('svg')).toBeNull();
  });

  it('as três telas passam o metadata, para o cancelamento aparecer', () => {
    for (const [arquivo, alvo] of [
      ['src/components/common/AtividadesScreen.tsx', 'act'],
      ['src/components/common/AtividadesScreen.tsx', 'atividade'],
      ['src/components/common/ActivityRow.tsx', 'a'],
      ['src/pages/admin/dashboard/AdminAtividadeDetalhesPage.tsx', 'item'],
    ]) {
      const fonte = readFileSync(path.join(RAIZ, arquivo), 'utf8');
      expect(fonte, arquivo).toContain(`<ActivityTypeIcon tipo={${alvo}.tipo} metadata={${alvo}.metadata} />`);
    }
  });

  it('a central de atividades e a lista do painel usam a mesma peça (sem ícones de traço próprios)', () => {
    const central = readFileSync(path.join(RAIZ, 'src/components/common/AtividadesScreen.tsx'), 'utf8');
    expect(central).not.toMatch(/function listIcon|function detailIcon/);
    expect(central.match(/<ActivityTypeIcon /g)?.length).toBe(2);
    const linha = readFileSync(path.join(RAIZ, 'src/components/common/ActivityRow.tsx'), 'utf8');
    expect(linha).toMatch(/h-10 w-10/);
  });
});
