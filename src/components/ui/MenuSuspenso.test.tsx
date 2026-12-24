// Menu dos 3 pontos: sempre inteiro na tela, nunca atrás da barra de baixo.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { posicaoDoMenu } from './MenuSuspenso';

const RAIZ = path.resolve(__dirname, '../../..');
const botao = (top: number, bottom = top + 40) => ({ top, bottom, right: 380 });

describe('posicaoDoMenu', () => {
  it('abre para baixo quando cabe', () => {
    const p = posicaoDoMenu({ ancora: botao(100), alturaMenu: 300, alturaJanela: 844, larguraJanela: 390, barraDeBaixo: 90 });
    expect(p.top).toBe(144);
    expect(p.right).toBe(10);
    expect(p.maxHeight).toBeUndefined();
  });

  it('abre para cima quando embaixo esbarraria na barra de baixo (o caso do print)', () => {
    const p = posicaoDoMenu({ ancora: botao(560), alturaMenu: 330, alturaJanela: 844, larguraJanela: 390, barraDeBaixo: 90 });
    expect(p.top + 330).toBeLessThanOrEqual(560);
    expect(p.top).toBe(560 - 4 - 330);
  });

  it('se não cabe nem em cima nem embaixo, fica dentro da área livre e rola por dentro', () => {
    const p = posicaoDoMenu({ ancora: botao(300), alturaMenu: 900, alturaJanela: 700, larguraJanela: 390, barraDeBaixo: 90 });
    expect(p.top).toBeGreaterThanOrEqual(8);
    expect(p.top + (p.maxHeight ?? 0)).toBeLessThanOrEqual(700 - 90 - 8);
  });
});

describe('Profissionais: menu dos 3 pontos', () => {
  const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/profissionais/AdminProfissionaisPage.tsx'), 'utf8');

  it('usa o menu que se posiciona sozinho (fora do cartão, acima da barra de baixo)', () => {
    expect(fonte).toMatch(/<MenuSuspenso\b/);
    expect(fonte).not.toMatch(/absolute right-0 z-50 mt-1/);
    const menu = readFileSync(path.join(RAIZ, 'src/components/ui/MenuSuspenso.tsx'), 'utf8');
    expect(menu).toMatch(/createPortal/);
    expect(menu).toMatch(/--bottom-nav-h/);
  });

  it('ícones ilustrados no tamanho de menu: editar, serviços, pacotes, horário de trabalho e de almoço', () => {
    for (const nome of ['lapis', 'brilho', 'vazio-pacotes', 'horario-trabalho', 'horario-almoco']) {
      expect(fonte, nome).toContain(`iconeSistema('${nome}', { tamanho: 'menu' })`);
    }
    expect(fonte).not.toMatch(/\b(Pencil|Sparkles|Layers|CalendarClock|Utensils)\b/);
  });

  it('o tamanho de menu é 20px e também trava (ignora a classe que vier)', () => {
    const Icone = iconeSistema('lapis', { tamanho: 'menu' });
    const { container } = render(<Icone className="h-10 w-10" />);
    const cls = container.querySelector('img')?.className ?? '';
    expect(cls).toContain('h-5 w-5');
    expect(cls).not.toContain('h-10');
  });
});

describe('Editar dados do profissional: atalhos ilustrados', () => {
  it('vincular serviços brilho, vincular pacotes vazio-pacotes, horário de almoço horario-almoco', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/profissionais/AdminEditProfissionalPage.tsx'), 'utf8');
    for (const nome of ['brilho', 'vazio-pacotes', 'horario-almoco']) expect(fonte, nome).toContain(`iconeSistema('${nome}')`);
    expect(fonte).not.toMatch(/\b(Sparkles|Layers|Utensils)\b/);
  });
});
