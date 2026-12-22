// 7.4: tela de serviços da clínica separada em partes. Aqui as partes puras
// (dados, filtro, ordem e o reducer da tela) e a guarda de que a tela só compõe.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ServiceModel } from '@/types/models';
import {
  DADOS_VAZIOS,
  PRECO_MAXIMO,
  estadoInicial,
  filtrarServicos,
  filtroAvancadoAtivo,
  montarDados,
  servicosReducer,
  type AcaoServicos,
  type DadosBrutos,
  type EstadoServicos,
} from './estadoServicos';

const svc = (id: string, nome: string, preco: number, categoriaNome: string | null = null) =>
  ({ id, nome, preco, categoriaNome }) as ServiceModel;

const LISTA = [
  svc('1', 'Peeling', 320, 'Facial'),
  svc('2', 'Drenagem', 235, 'Corporal'),
  svc('3', 'Limpeza', 150, 'Facial'),
  svc('4', 'Botox', 1800, 'Injetáveis'),
];

const nomes = (l: ServiceModel[]) => l.map((s) => s.nome);

describe('montarDados', () => {
  it('sem dados ainda: tudo vazio', () => {
    expect(montarDados(undefined)).toBe(DADOS_VAZIOS);
  });

  it('separa as promoções de serviço e de pacote e mostra só categorias com serviço ativo', () => {
    const bruto: DadosBrutos = {
      srvs: LISTA,
      cats: [{ nome: 'facial' }, { nome: 'Capilar' }, { nome: 'Corporal' }, { nome: 'Injetáveis' }],
      pkgs: [],
      promos: [{ servicoId: '1' }, { pacoteId: 'p1' }, { servicoId: null, pacoteId: null }],
      profs: [],
      avals: [],
      hours: {},
    };
    const d = montarDados(bruto);
    expect([...d.servicoPromoIds]).toEqual(['1']);
    expect([...d.pacotePromoIds]).toEqual(['p1']);
    // compara sem caixa e mantém a ordem e o nome do cadastro de categorias
    expect(d.categoriasDisponiveis).toEqual(['facial', 'Corporal', 'Injetáveis']);
  });
});

describe('filtrarServicos', () => {
  it('sem filtro: todos, na ordem que vieram', () => {
    expect(nomes(filtrarServicos(LISTA, null, PRECO_MAXIMO, 'Popularidade'))).toEqual([
      'Peeling',
      'Drenagem',
      'Limpeza',
      'Botox',
    ]);
  });

  it('categoria e preço máximo cortam a lista', () => {
    expect(nomes(filtrarServicos(LISTA, 'Facial', PRECO_MAXIMO, 'Popularidade'))).toEqual(['Peeling', 'Limpeza']);
    expect(nomes(filtrarServicos(LISTA, null, 300, 'Popularidade'))).toEqual(['Drenagem', 'Limpeza']);
  });

  it('ordena por preço e por nome sem mexer na lista original', () => {
    const copia = [...LISTA];
    expect(nomes(filtrarServicos(LISTA, null, PRECO_MAXIMO, 'Preço: Menor'))).toEqual(['Limpeza', 'Drenagem', 'Peeling', 'Botox']);
    expect(nomes(filtrarServicos(LISTA, null, PRECO_MAXIMO, 'Preço: Maior'))).toEqual(['Botox', 'Peeling', 'Drenagem', 'Limpeza']);
    expect(nomes(filtrarServicos(LISTA, null, PRECO_MAXIMO, 'A-Z'))).toEqual(['Botox', 'Drenagem', 'Limpeza', 'Peeling']);
    expect(LISTA).toEqual(copia);
  });

  it('o botão de filtro acende só fora do padrão', () => {
    expect(filtroAvancadoAtivo(PRECO_MAXIMO, 'Popularidade')).toBe(false);
    expect(filtroAvancadoAtivo(1900, 'Popularidade')).toBe(true);
    expect(filtroAvancadoAtivo(PRECO_MAXIMO, 'A-Z')).toBe(true);
  });
});

describe('servicosReducer', () => {
  const rodar = (acoes: AcaoServicos[], ini: EstadoServicos = estadoInicial(null)) => acoes.reduce(servicosReducer, ini);

  it('estado inicial: aba de serviços, categoria vinda da navegação, filtros no padrão', () => {
    const s = estadoInicial('Facial');
    expect(s).toMatchObject({ activeTab: 'procedimentos', categoriaSelecionada: 'Facial', maxPrice: PRECO_MAXIMO, sortBy: 'Popularidade' });
  });

  it('escolher categoria fecha o menu', () => {
    const s = rodar([{ type: 'alternarMenuCategoria' }, { type: 'escolherCategoria', categoria: 'Corporal' }]);
    expect(s.showCategoryMenu).toBe(false);
    expect(s.categoriaSelecionada).toBe('Corporal');
  });

  it('fechar o menu já fechado não troca o estado (clique fora não redesenha a tela)', () => {
    const s = estadoInicial(null);
    expect(servicosReducer(s, { type: 'fecharMenuCategoria' })).toBe(s);
  });

  it('limpar filtros volta preço e ordem ao padrão', () => {
    const s = rodar([{ type: 'maxPrice', valor: 500 }, { type: 'sortBy', valor: 'A-Z' }, { type: 'limparFiltros' }]);
    expect(s.maxPrice).toBe(PRECO_MAXIMO);
    expect(s.sortBy).toBe('Popularidade');
  });

  it('fechar a busca limpa o texto e os resultados; apagar o texto limpa os resultados', () => {
    const aberta = rodar([
      { type: 'alternarBusca' },
      { type: 'digitarBusca', q: 'lim' },
      { type: 'resultadosBusca', resultados: [LISTA[2]] },
    ]);
    expect(aberta.searchResults).toHaveLength(1);
    expect(servicosReducer(aberta, { type: 'digitarBusca', q: '' }).searchResults).toEqual([]);
    expect(servicosReducer(aberta, { type: 'digitarBusca', q: 'limp' }).searchResults).toHaveLength(1);
    expect(servicosReducer(aberta, { type: 'alternarBusca' })).toMatchObject({ showSearch: false, searchQuery: '', searchResults: [] });
  });

  it('escolher um resultado leva ao serviço: aba de serviços, categoria dele, destaque, busca fechada', () => {
    const s = rodar([{ type: 'aba', aba: 'pacotes' }, { type: 'alternarBusca' }, { type: 'digitarBusca', q: 'pee' }, { type: 'destacarServico', servico: LISTA[0] }]);
    expect(s).toMatchObject({ activeTab: 'procedimentos', categoriaSelecionada: 'Facial', highlightedId: '1', showSearch: false, searchQuery: '' });
  });

  it('serviço vindo da navegação: categoria e destaque, sem trocar de aba nem fechar a busca', () => {
    const s = rodar([{ type: 'aba', aba: 'detalhes' }, { type: 'alternarBusca' }, { type: 'servicoInicial', servico: LISTA[1] }]);
    expect(s).toMatchObject({ activeTab: 'detalhes', showSearch: true, categoriaSelecionada: 'Corporal', highlightedId: '2' });
  });
});

describe('ServicosPage só compõe', () => {
  const pagina = readFileSync(path.resolve(__dirname, '../../pages/usuario/servicos/ServicosPage.tsx'), 'utf-8');

  it('estado no reducer, dados no hook, abas em features/servicos', () => {
    expect(pagina).not.toMatch(/\buseState\b|\buseQuery\b/);
    expect(pagina).toContain('useServicosPage(');
    expect(pagina.split('\n').length).toBeLessThan(250);
  });

  it('celular: arrastar o conteúdo troca de aba, na mesma ordem da faixa', () => {
    expect(pagina).toContain('useArrastarLateral({');
    expect(pagina).toMatch(/total: ORDEM_ABAS\.length/);
    expect(pagina).toMatch(/<div ref=\{arrastoRef\} data-abas-arrasto="">/);
    expect(pagina).toContain('<AbasServicos ativa={activeTab}');
  });
});
