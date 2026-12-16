// Linha do tempo da ficha da cliente (item 11.3, PR C): anamnese, termos, evoluções e
// fotos na mesma lista, da mais recente para a mais antiga. E a escolha de duas fotos
// de qualquer data para comparar lado a lado.
import type { FichaAnamneseModel, FotoMomento, FotoSessaoModel, TermoAssinadoModel } from '@/types/models';
import type { Evolucao } from '@/features/evolucao/evolucao';
import { diaLocal } from '@/features/evolucao/evolucao';
import { parseData } from '@/utils/format';

export type TipoItem = 'anamnese' | 'termo' | 'evolucao' | 'foto';
export type FiltroLinha = 'todos' | TipoItem;
export const TIPOS: TipoItem[] = ['evolucao', 'foto', 'anamnese', 'termo'];

interface Base {
  id: string;
  /** Data que ordena: ISO com hora, ou só o dia ("2026-12-07"). */
  data: string;
}
export type ItemLinha =
  | (Base & { tipo: 'anamnese'; ficha: FichaAnamneseModel })
  | (Base & { tipo: 'termo'; termo: TermoAssinadoModel })
  | (Base & { tipo: 'evolucao'; evolucao: Evolucao })
  | (Base & { tipo: 'foto'; sessao: FotoSessaoModel });

export interface Fontes {
  fichas: FichaAnamneseModel[];
  termos: TermoAssinadoModel[];
  evolucoes: Evolucao[];
  fotos: FotoSessaoModel[];
}

const SO_DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Momento para ordenar. Só o dia vale o meio-dia local, para não cair no dia anterior. */
const instante = (data: string): number => {
  if (!data) return Number.NEGATIVE_INFINITY;
  const d = parseData(data);
  if (SO_DIA.test(data)) d.setHours(12);
  return d.getTime();
};

/** Dia no fuso de Brasília ("2026-12-07"). */
export const diaDoItem = (data: string): string => (SO_DIA.test(data) ? data : diaLocal(data));

export function montarLinhaDoTempo({ fichas, termos, evolucoes, fotos }: Fontes): ItemLinha[] {
  const itens: ItemLinha[] = [
    ...evolucoes.map((evolucao) => ({ tipo: 'evolucao' as const, id: evolucao.id, data: evolucao.dataAtendimento, evolucao })),
    // O dia das fotos é o que a profissional informou; sem ele, o do atendimento.
    ...fotos.map((sessao) => ({
      tipo: 'foto' as const,
      id: sessao.id,
      data: sessao.dataSessao ?? sessao.dataHora ?? sessao.criadoEm ?? '',
      sessao,
    })),
    ...fichas.map((ficha) => ({ tipo: 'anamnese' as const, id: ficha.id, data: ficha.dataHora ?? ficha.criadoEm ?? '', ficha })),
    ...termos.map((termo) => ({ tipo: 'termo' as const, id: termo.id, data: termo.assinadoEm, termo })),
  ];
  // sort é estável: no mesmo instante, fica a ordem de TIPOS (evolução antes das fotos).
  return itens.sort((a, b) => instante(b.data) - instante(a.data));
}

export const filtrarLinha = (itens: ItemLinha[], filtro: FiltroLinha) =>
  filtro === 'todos' ? itens : itens.filter((i) => i.tipo === filtro);

export const contarPorTipo = (itens: ItemLinha[]): Record<TipoItem, number> => {
  const n: Record<TipoItem, number> = { evolucao: 0, foto: 0, anamnese: 0, termo: 0 };
  for (const i of itens) n[i.tipo] += 1;
  return n;
};

/** Agrupa por mês ("2026-12"), mantendo a ordem da lista. Item sem data fica em "". */
export function agruparPorMes(itens: ItemLinha[]): { mes: string; itens: ItemLinha[] }[] {
  const grupos: { mes: string; itens: ItemLinha[] }[] = [];
  for (const item of itens) {
    const mes = item.data ? diaDoItem(item.data).slice(0, 7) : '';
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.mes === mes) ultimo.itens.push(item);
    else grupos.push({ mes, itens: [item] });
  }
  return grupos;
}

/** "Dezembro de 2026" no idioma da tela. */
export const nomeDoMes = (mes: string, lang = 'pt-BR') => {
  const texto = parseData(`${mes}-01`).toLocaleDateString(lang, { month: 'long', year: 'numeric' });
  return texto.charAt(0).toLocaleUpperCase(lang) + texto.slice(1);
};

/* ------------------------------ comparar fotos ------------------------------ */

export interface FotoComparavel {
  id: string;
  url: string;
  momento: FotoMomento;
  legenda: string | null;
  sessaoId: string;
  sessaoTitulo: string;
  regiao: string | null;
  data: string;
}

/** Todas as fotos com URL, da mais antiga para a mais nova; na mesma sessão, antes primeiro. */
export function fotosComparaveis(sessoes: FotoSessaoModel[]): FotoComparavel[] {
  const ordemMomento = (m: FotoMomento) => (m === 'antes' ? 0 : 1);
  return sessoes
    .flatMap((s) =>
      (s.arquivos ?? [])
        .filter((a) => !!a.url)
        .map((a) => ({
          id: a.id,
          url: a.url as string,
          momento: a.momento,
          legenda: a.legenda ?? null,
          sessaoId: s.id,
          sessaoTitulo: s.titulo,
          regiao: s.regiao ?? null,
          data: s.dataSessao ?? s.dataHora ?? s.criadoEm ?? '',
          ordem: a.ordem,
        })),
    )
    .sort(
      (a, b) =>
        instante(a.data) - instante(b.data) ||
        (a.sessaoId === b.sessaoId ? ordemMomento(a.momento) - ordemMomento(b.momento) || a.ordem - b.ordem : 0),
    )
    .map(({ ordem: _ordem, ...foto }) => foto);
}

/** Toque numa foto: marca ou desmarca. Com duas marcadas, a terceira substitui a primeira. */
export function alternarEscolha(escolhidas: string[], id: string): string[] {
  if (escolhidas.includes(id)) return escolhidas.filter((x) => x !== id);
  return escolhidas.length < 2 ? [...escolhidas, id] : [escolhidas[1], id];
}

/** O par escolhido, a mais antiga à esquerda. */
export function parEscolhido(fotos: FotoComparavel[], escolhidas: string[]): [FotoComparavel, FotoComparavel] | null {
  if (escolhidas.length !== 2) return null;
  const par = escolhidas.map((id) => fotos.find((f) => f.id === id));
  if (!par[0] || !par[1]) return null;
  const [a, b] = par as [FotoComparavel, FotoComparavel];
  return fotos.indexOf(a) <= fotos.indexOf(b) ? [a, b] : [b, a];
}
