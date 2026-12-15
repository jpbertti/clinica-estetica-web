// Avaliações na página da clínica (item 14.1): a nota aparece no topo e leva à aba de
// avaliações; a média e o total vêm da mesma conta da lista de clínicas (todas as
// avaliações), não só das 50 mais recentes carregadas na aba.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

// O jsdom daqui não tem localStorage, e o idioma escolhido fica guardado nele.
vi.hoisted(() => {
  const dados = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => dados.get(k) ?? null,
      setItem: (k: string, v: string) => void dados.set(k, v),
      removeItem: (k: string) => void dados.delete(k),
      clear: () => dados.clear(),
      key: (i: number) => [...dados.keys()][i] ?? null,
      get length() { return dados.size; },
    },
  });
});

import type { EvaluationModel } from '@/types/models';
import { AvaliacoesTab } from './AvaliacoesTab';
import { NotaClinica } from './NotaClinica';

const avaliacao = (id: string, nota: number): EvaluationModel => ({
  id,
  agendamentoId: '',
  clienteId: '',
  profissionalId: '',
  nota,
  comentario: `Comentário ${id}`,
  tags: [],
  fotos: [],
  criadoEm: '2026-12-01T12:00:00Z',
  clientName: 'Ana S.',
});

describe('nota no topo da página da clínica', () => {
  it('mostra a nota e o total e abre as avaliações ao tocar', async () => {
    const abrir = vi.fn();
    render(<NotaClinica resumo={{ nota: 4.8, avaliacoes: 12 }} onAbrir={abrir} />);
    const botao = screen.getByRole('button', { name: 'Nota 4,8 de 5, 12 avaliações' });
    expect(botao).toHaveTextContent('4,8');
    expect(botao).toHaveTextContent('(12 avaliações)');
    await userEvent.click(botao);
    expect(abrir).toHaveBeenCalledOnce();
  });

  it('uma avaliação só: singular', () => {
    render(<NotaClinica resumo={{ nota: 5, avaliacoes: 1 }} onAbrir={() => {}} />);
    expect(screen.getByRole('button', { name: 'Nota 5,0 de 5, 1 avaliação' })).toBeInTheDocument();
  });

  it('sem avaliações, ou sem a nota carregada, não mostra nada', () => {
    const { container, rerender } = render(<NotaClinica resumo={{ nota: null, avaliacoes: 0 }} onAbrir={() => {}} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<NotaClinica resumo={null} onAbrir={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('aba de avaliações', () => {
  it('média e total vêm do resumo, como na lista de clínicas', () => {
    render(<AvaliacoesTab loading={false} avaliacoes={[avaliacao('a', 5), avaliacao('b', 5)]} resumo={{ nota: 4.6, avaliacoes: 80 }} />);
    expect(screen.getByText('4,6')).toBeInTheDocument();
    expect(screen.getByText('(80 avaliações)')).toBeInTheDocument();
    expect(screen.getByText('Mostrando as 2 mais recentes.')).toBeInTheDocument();
  });

  it('com todas carregadas, não avisa nada a mais', () => {
    render(<AvaliacoesTab loading={false} avaliacoes={[avaliacao('a', 4), avaliacao('b', 5)]} resumo={{ nota: 4.5, avaliacoes: 2 }} />);
    expect(screen.getByText('4,5')).toBeInTheDocument();
    expect(screen.queryByText(/mais recentes/)).not.toBeInTheDocument();
  });

  it('sem o resumo, calcula com o que carregou', () => {
    render(<AvaliacoesTab loading={false} avaliacoes={[avaliacao('a', 4), avaliacao('b', 5)]} resumo={null} />);
    expect(screen.getByText('4,5')).toBeInTheDocument();
    expect(screen.getByText('(2 avaliações)')).toBeInTheDocument();
  });
});

describe('página da clínica', () => {
  const ler = (p: string) => readFileSync(path.resolve(__dirname, p), 'utf-8');

  it('o resumo usa a mesma consulta (e o mesmo cache) da lista de clínicas', () => {
    const hook = ler('./useServicosPage.ts');
    const lista = ler('../../pages/cliente/ClinicasListPage.tsx');
    const chave = "['cliente', 'clinicas-vitrine']";
    expect(lista).toContain(chave);
    expect(hook).toContain(chave);
    expect(hook).toContain('clinicasRepo.vitrine()');
  });

  it('o topo mostra a nota e a aba recebe o resumo', () => {
    const pagina = ler('../../pages/usuario/servicos/ServicosPage.tsx');
    expect(pagina).toMatch(/<NotaClinica\s+resumo=\{resumo\}/);
    expect(pagina).toMatch(/<AvaliacoesTab[^>]*resumo=\{resumo\}/);
  });
});
