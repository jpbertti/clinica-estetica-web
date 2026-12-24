// Notificações (admin, profissional e cliente): cada tipo com o ícone ilustrado combinado com o usuário.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { IconeNotificacao } from './IconeNotificacao';

const RAIZ = path.resolve(__dirname, '../../..');

const icone = (tipo: string | null, paraCliente = false) =>
  render(<IconeNotificacao tipo={tipo} paraCliente={paraCliente} />)
    .container.querySelector('[data-icone-sistema]')
    ?.getAttribute('data-icone-sistema') ?? null;

describe('IconeNotificacao', () => {
  it.each([
    ['agendamento', 'calendario'],
    ['cancelamento', 'calendario-cancelado'],
    ['reagendamento', 'calendario-reagendamento'],
    ['confirmado', 'calendario-confirmado'],
    ['concluido', 'calendario-confirmado'],
    ['status_change', 'calendario-horario'],
    ['avaliacao', 'brilho'],
    ['avaliacao_recebida', 'brilho'],
    ['boas_vindas', 'brilho'],
    ['avaliar', 'vazio-avaliacoes'],
    ['avaliacao_baixa', 'vazio-avaliacoes'],
    ['pagamento', 'cartao'],
    ['fidelidade', 'vazio-fidelidade'],
    ['novo_usuario', 'user'],
    ['novo_profissional', 'adicionar-profissional'],
    ['orcamento', 'orcamentos'],
    ['link_pagamento', 'link-pagamento'],
    ['aniversario', 'aniversario'],
    ['orientacoes', 'orientacao-pos-atendimento'],
    ['insumos_alerta', 'insumos'],
  ])('%s → %s', (tipo, nome) => {
    expect(icone(tipo)).toBe(nome);
  });

  it('aniversário do cliente usa o presente; o da clínica segue com aniversario', () => {
    expect(icone('aniversario', true)).toBe('presente');
    expect(icone('aniversario', false)).toBe('aniversario');
    expect(icone('agendamento', true)).toBe('calendario');
  });

  it.each([null, 'no_show', 'qualquer_outro'])('%s (as do sino) → vazio-notificacoes', (tipo) => {
    expect(icone(tipo)).toBe('vazio-notificacoes');
  });

  it.each(['assinatura', 'novo_procedimento', 'retorno'])('%s ainda sem desenho combinado: segue de traço', (tipo) => {
    const { container } = render(<IconeNotificacao tipo={tipo} />);
    expect(container.querySelector('[data-icone-sistema]')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('o modal de notificações usa a peça e sabe se quem vê é cliente', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/components/common/UserNotificationsModal.tsx'), 'utf8');
    expect(fonte).not.toMatch(/function iconFor/);
    expect(fonte.match(/<IconeNotificacao /g)?.length).toBe(2);
    expect(fonte).toMatch(/userTipo === 'cliente'/);
  });
});
