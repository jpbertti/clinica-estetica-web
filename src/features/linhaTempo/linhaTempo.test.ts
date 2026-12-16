// Linha do tempo e comparação de fotos (item 11.3, PR C): regras puras.
import { describe, expect, it } from 'vitest';
import type { FichaAnamneseModel, FotoSessaoModel, TermoAssinadoModel } from '@/types/models';
import type { Evolucao } from '@/features/evolucao/evolucao';
import {
  agruparPorMes,
  alternarEscolha,
  contarPorTipo,
  filtrarLinha,
  fotosComparaveis,
  montarLinhaDoTempo,
  nomeDoMes,
  parEscolhido,
} from './linhaTempo';

const evolucao = (id: string, dataAtendimento: string) => ({ id, dataAtendimento }) as Evolucao;
const ficha = (id: string, dataHora: string | null, criadoEm: string) => ({ id, dataHora, criadoEm }) as FichaAnamneseModel;
const termo = (id: string, assinadoEm: string) => ({ id, assinadoEm }) as TermoAssinadoModel;
const sessao = (id: string, over: Partial<FotoSessaoModel> = {}) =>
  ({ id, titulo: `Sessão ${id}`, arquivos: [], ...over }) as FotoSessaoModel;
const arquivo = (id: string, momento: 'antes' | 'depois', ordem = 0, url: string | null = `https://x/${id}.webp`) => ({
  id,
  sessaoId: '',
  momento,
  storagePath: id,
  ordem,
  url,
});

describe('linha do tempo', () => {
  const itens = montarLinhaDoTempo({
    evolucoes: [evolucao('e1', '2026-12-07T18:00:00Z')],
    fotos: [sessao('f1', { dataSessao: '2026-12-07', dataHora: '2026-11-01T12:00:00Z' })],
    fichas: [ficha('a1', null, '2026-11-20T13:00:00Z')],
    termos: [termo('t1', '2026-12-14T13:00:00Z')],
  });

  it('junta os quatro tipos, do mais recente para o mais antigo', () => {
    expect(itens.map((i) => i.id)).toEqual(['t1', 'e1', 'f1', 'a1']);
  });

  it('as fotos usam o dia informado, e só ele, antes do dia do atendimento', () => {
    expect(itens.find((i) => i.id === 'f1')?.data).toBe('2026-12-07');
  });

  it('a anamnese sem atendimento usa a data em que foi criada', () => {
    expect(itens.find((i) => i.id === 'a1')?.data).toBe('2026-11-20T13:00:00Z');
  });

  it('filtra por tipo e conta cada um', () => {
    expect(filtrarLinha(itens, 'foto').map((i) => i.id)).toEqual(['f1']);
    expect(filtrarLinha(itens, 'todos')).toHaveLength(4);
    expect(contarPorTipo(itens)).toEqual({ evolucao: 1, foto: 1, anamnese: 1, termo: 1 });
  });

  it('agrupa por mês no fuso de Brasília', () => {
    // 02h UTC de 1º de dezembro ainda é 30 de novembro em Brasília.
    const grupos = agruparPorMes(
      montarLinhaDoTempo({
        evolucoes: [evolucao('e1', '2026-12-07T18:00:00Z'), evolucao('e2', '2026-12-01T02:00:00Z')],
        fotos: [],
        fichas: [],
        termos: [],
      }),
    );
    expect(grupos.map((g) => [g.mes, g.itens.map((i) => i.id)])).toEqual([
      ['2026-12', ['e1']],
      ['2026-11', ['e2']],
    ]);
  });

  it('nome do mês com a primeira letra maiúscula', () => {
    expect(nomeDoMes('2026-12')).toBe('Dezembro de 2026');
  });
});

describe('comparar fotos', () => {
  const sessoes = [
    sessao('nova', { dataSessao: '2026-12-10', arquivos: [arquivo('n-depois', 'depois'), arquivo('n-antes', 'antes')] }),
    sessao('velha', { dataSessao: '2026-09-01', arquivos: [arquivo('v-antes', 'antes'), arquivo('sem-url', 'depois', 1, null)] }),
  ];
  const fotos = fotosComparaveis(sessoes);

  it('lista da mais antiga para a mais nova, com antes primeiro, e deixa de fora foto sem URL', () => {
    expect(fotos.map((f) => f.id)).toEqual(['v-antes', 'n-antes', 'n-depois']);
    expect(fotos[0]).toMatchObject({ sessaoTitulo: 'Sessão velha', data: '2026-09-01' });
  });

  it('marca até duas; a terceira substitui a primeira; tocar de novo desmarca', () => {
    let escolhidas = alternarEscolha([], 'a');
    escolhidas = alternarEscolha(escolhidas, 'b');
    expect(alternarEscolha(escolhidas, 'c')).toEqual(['b', 'c']);
    expect(alternarEscolha(escolhidas, 'a')).toEqual(['b']);
  });

  it('o par fica com a mais antiga à esquerda, em qualquer ordem de escolha', () => {
    expect(parEscolhido(fotos, ['n-depois', 'v-antes'])?.map((f) => f.id)).toEqual(['v-antes', 'n-depois']);
    expect(parEscolhido(fotos, ['n-depois'])).toBeNull();
    expect(parEscolhido(fotos, ['n-depois', 'sumiu'])).toBeNull();
  });
});
