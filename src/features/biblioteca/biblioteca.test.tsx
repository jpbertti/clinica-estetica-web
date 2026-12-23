// Biblioteca de imagens: ícones de categoria e fotos de serviço prontas (public/icons).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CategoryIcon } from '@/lib/categoryIcon';
import {
  ICONES_CATEGORIA,
  IMAGENS_SERVICO,
  buscarNaBiblioteca,
  caminhoIconeCategoria,
  caminhoImagemServico,
  ehDaBiblioteca,
} from './biblioteca';
import { GradeBiblioteca } from './GradeBiblioteca';

const RAIZ = path.resolve(__dirname, '../../..');
const arquivosDa = (pasta: string) =>
  readdirSync(path.join(RAIZ, 'public/icons', pasta)).map((n) => n.replace(/\.webp$/, '')).sort();

describe('lista da biblioteca', () => {
  it('bate com os arquivos das pastas (nem a mais, nem a menos)', () => {
    expect(ICONES_CATEGORIA.map((i) => i.arquivo).sort()).toEqual(arquivosDa('icones-categorias'));
    expect(IMAGENS_SERVICO.map((i) => i.arquivo).sort()).toEqual(arquivosDa('imagens-servicos'));
  });

  it('WebP (os ícones do sistema em AVIF), com nome que serve de endereço, e leves', () => {
    for (const pasta of ['icones-categorias', 'icones-sistema', 'imagens-servicos']) {
      const dir = path.join(RAIZ, 'public/icons', pasta);
      const formato = pasta === 'icones-sistema' ? /^[a-z0-9-]+\.avif$/ : /^[a-z0-9-]+\.webp$/;
      for (const nome of readdirSync(dir)) {
        expect(nome, `${pasta}/${nome}`).toMatch(formato);
        const limite = pasta === 'imagens-servicos' ? 250_000 : 60_000;
        expect(statSync(path.join(dir, nome)).size, `${pasta}/${nome}`).toBeLessThan(limite);
      }
    }
  });

  it('nomes únicos e o caminho salvo é reconhecido como da biblioteca', () => {
    for (const lista of [ICONES_CATEGORIA, IMAGENS_SERVICO]) {
      expect(new Set(lista.map((i) => i.nome)).size).toBe(lista.length);
    }
    expect(caminhoImagemServico('melasma')).toBe('/icons/imagens-servicos/melasma.webp');
    expect(ehDaBiblioteca(caminhoIconeCategoria('limpeza-facial'))).toBe(true);
    expect(ehDaBiblioteca('https://x.supabase.co/a.png')).toBe(false);
    expect(ehDaBiblioteca('/icons/../segredo.webp')).toBe(false);
  });

  it('busca sem diferenciar acento nem maiúscula, com várias palavras', () => {
    expect(buscarNaBiblioteca(IMAGENS_SERVICO, 'criolipolise').map((i) => i.arquivo)).toEqual(['criolipolise']);
    expect(buscarNaBiblioteca(IMAGENS_SERVICO, 'HIDRATAÇÃO').map((i) => i.arquivo)).toEqual(['hidratacao-facial']);
    expect(buscarNaBiblioteca(ICONES_CATEGORIA, 'limpeza lupa').map((i) => i.arquivo)).toEqual(['limpeza-facial-lupa']);
    expect(buscarNaBiblioteca(ICONES_CATEGORIA, '  ')).toHaveLength(ICONES_CATEGORIA.length);
  });
});

describe('ícone da categoria', () => {
  it('caminho da biblioteca vira imagem; ícone antigo salvo continua aparecendo', () => {
    const { container, rerender } = render(<CategoryIcon iconeUrl="/icons/icones-categorias/peeling.webp" />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/icons/icones-categorias/peeling.webp');
    rerender(<CategoryIcon iconeUrl="spa" />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('a janela de categoria não oferece mais os ícones antigos, só a biblioteca', () => {
    const tela = readFileSync(path.join(RAIZ, 'src/components/admin/CategoriaFormModal.tsx'), 'utf-8');
    expect(tela).not.toMatch(/CATEGORY_ICON_KEYS|CATEGORY_ICONS/);
    expect(tela).toMatch(/<GradeBiblioteca\s+tipo="icone"\s+itens=\{ICONES_CATEGORIA\}/);
  });
});

describe('grade da biblioteca', () => {
  it('filtra pela busca e devolve o caminho da escolhida', () => {
    const onEscolher = vi.fn();
    render(
      <GradeBiblioteca tipo="foto" itens={IMAGENS_SERVICO} caminho={caminhoImagemServico} escolhido={null} onEscolher={onEscolher} />,
    );
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'sobrancelha' } });
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Design de sobrancelhas' }));
    expect(onEscolher).toHaveBeenCalledWith('/icons/imagens-servicos/design-sobrancelhas.webp');
  });

  it('marca a escolhida', () => {
    render(
      <GradeBiblioteca
        tipo="icone"
        itens={ICONES_CATEGORIA}
        caminho={caminhoIconeCategoria}
        escolhido="/icons/icones-categorias/manicure.webp"
        onEscolher={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: 'Manicure' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Pedicure' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('serviço e pacote têm "Escolher da biblioteca" ao lado da foto', () => {
    for (const f of ['src/components/admin/ProcedimentoForm.tsx', 'src/pages/admin/servicos/AdminAddEditPacotePage.tsx']) {
      expect(readFileSync(path.join(RAIZ, f), 'utf-8'), f).toContain('<EscolherFotoBiblioteca');
    }
  });
});
