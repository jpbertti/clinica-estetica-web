// Orientações pós-procedimento (14.4): tipos e regras das telas, sem acesso ao
// banco. O envio, a troca das variáveis e a cópia congelada ficam no banco
// (migration 20270110000000_orientacoes_pos.sql).
import type { Json } from '@/types/database';

/** Um item da lista "Para usar em casa" (o receituário). */
export interface ProdutoCasa {
  nome: string;
  /** Como e quando usar (pode ficar vazio). */
  uso: string;
  /** Produto do catálogo da clínica, quando veio de lá. */
  produtoId?: string;
}

export interface ModeloOrientacao {
  id: string;
  clinicaId: string;
  titulo: string;
  texto: string;
  produtos: ProdutoCasa[];
  ativo: boolean;
  compartilhado: boolean;
  criadoPor: string | null;
  servicoIds: string[];
}

export interface OrientacaoEnviada {
  id: string;
  clinicaId: string;
  clienteId: string;
  agendamentoId: string | null;
  profissionalId: string | null;
  modeloId: string | null;
  clinicaNome: string;
  servicoNome: string | null;
  profissionalNome: string | null;
  dataAtendimento: string | null;
  titulo: string;
  texto: string;
  produtos: ProdutoCasa[];
  origem: 'automatico' | 'manual';
  email: boolean;
  lidaEm: string | null;
  criadoEm: string;
}

/** O que a tela edita (modelo novo ou existente). */
export interface RascunhoModelo {
  titulo: string;
  texto: string;
  produtos: ProdutoCasa[];
  servicoIds: string[];
  ativo: boolean;
  compartilhado: boolean;
}

export const LIMITES = { titulo: 120, texto: 5000, produtos: 20, nomeProduto: 120, uso: 300 } as const;

/** As variáveis que o banco troca no envio. */
export const VARIAVEIS = ['cliente', 'servico', 'profissional', 'clinica', 'data'] as const;
export type Variavel = (typeof VARIAVEIS)[number];

export const RASCUNHO_VAZIO: RascunhoModelo = {
  titulo: '',
  texto: '',
  produtos: [],
  servicoIds: [],
  ativo: true,
  compartilhado: true,
};

/** Lê a lista do banco ([{nome, uso, produto_id?}]), ignorando o que não serve. */
export function lerProdutos(json: Json | null | undefined): ProdutoCasa[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((p) => {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return [];
    const nome = typeof p.nome === 'string' ? p.nome : '';
    if (!nome) return [];
    const uso = typeof p.uso === 'string' ? p.uso : '';
    const produtoId = typeof p.produto_id === 'string' ? p.produto_id : undefined;
    return [produtoId ? { nome, uso, produtoId } : { nome, uso }];
  });
}

/** A lista para o banco: sem linhas vazias, com os espaços aparados. */
export function produtosParaSalvar(produtos: ProdutoCasa[]): Json {
  return produtos
    .map((p) => ({ nome: p.nome.replace(/\s+/g, ' ').trim(), uso: p.uso.trim(), produtoId: p.produtoId }))
    .filter((p) => p.nome)
    .map((p) => (p.produtoId ? { nome: p.nome, uso: p.uso, produto_id: p.produtoId } : { nome: p.nome, uso: p.uso }));
}

export type ErroModelo =
  | 'orientacoes.erro.titulo'
  | 'orientacoes.erro.texto'
  | 'orientacoes.erro.produtos'
  | 'orientacoes.erro.produtoLongo'
  | 'orientacoes.erro.privadoComServico';

/** A chave i18n do primeiro problema do rascunho, ou null. Mesmas regras do banco. */
export function validarModelo(r: RascunhoModelo): ErroModelo | null {
  const titulo = r.titulo.replace(/\s+/g, ' ').trim();
  if (!titulo || titulo.length > LIMITES.titulo) return 'orientacoes.erro.titulo';
  const texto = r.texto.trim();
  if (!texto || texto.length > LIMITES.texto) return 'orientacoes.erro.texto';
  const produtos = r.produtos.filter((p) => p.nome.trim());
  if (produtos.length > LIMITES.produtos) return 'orientacoes.erro.produtos';
  if (produtos.some((p) => p.nome.trim().length > LIMITES.nomeProduto || p.uso.trim().length > LIMITES.uso)) {
    return 'orientacoes.erro.produtoLongo';
  }
  if (r.ativo && r.servicoIds.length > 0 && !r.compartilhado) return 'orientacoes.erro.privadoComServico';
  return null;
}

export interface ValoresVariaveis {
  cliente?: string | null;
  servico?: string | null;
  profissional?: string | null;
  clinica?: string | null;
  /** DD/MM/AAAA. */
  data?: string | null;
}

const primeiro = (nome?: string | null) => (nome ?? '').trim().split(/\s+/)[0] ?? '';

/** Troca as variáveis como o banco (fn_orientacoes_texto): cliente e profissional pelo primeiro nome. */
export function preencherVariaveis(texto: string, v: ValoresVariaveis): string {
  return texto
    .replaceAll('{{cliente}}', primeiro(v.cliente))
    .replaceAll('{{servico}}', v.servico ?? '')
    .replaceAll('{{profissional}}', primeiro(v.profissional))
    .replaceAll('{{clinica}}', v.clinica ?? '')
    .replaceAll('{{data}}', v.data ?? '');
}

/** O modelo que vale para o serviço (ativo), se houver. */
export function modeloDoServico(modelos: ModeloOrientacao[], servicoId: string | null | undefined) {
  if (!servicoId) return null;
  return modelos.find((m) => m.ativo && m.servicoIds.includes(servicoId)) ?? null;
}

/** Serviços já ligados a outro modelo (o banco recusa o mesmo serviço em dois). */
export function servicosEmOutroModelo(modelos: ModeloOrientacao[], modeloId: string | null): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const m of modelos) {
    if (m.id === modeloId) continue;
    for (const s of m.servicoIds) mapa.set(s, m.titulo);
  }
  return mapa;
}

/** O texto em blocos: linhas que começam com "-" ou "•" viram itens de lista. */
export type Bloco = { tipo: 'paragrafo'; texto: string } | { tipo: 'lista'; itens: string[] };

export function blocosDoTexto(texto: string): Bloco[] {
  const blocos: Bloco[] = [];
  for (const linha of texto.split(/\r?\n/)) {
    const t = linha.trim();
    if (!t) continue;
    const item = /^[-•*]\s*(.+)$/.exec(t);
    const ultimo = blocos[blocos.length - 1];
    if (item) {
      if (ultimo?.tipo === 'lista') ultimo.itens.push(item[1]);
      else blocos.push({ tipo: 'lista', itens: [item[1]] });
    } else {
      blocos.push({ tipo: 'paragrafo', texto: t });
    }
  }
  return blocos;
}

/** Exemplos prontos para a clínica copiar e ajustar. */
export const EXEMPLOS: readonly { titulo: string; texto: string; produtos: ProdutoCasa[] }[] = [
  {
    titulo: 'Cuidados após a limpeza de pele',
    texto: [
      'Olá, {{cliente}}! Estes são os cuidados para os próximos dias:',
      '- Não usar maquiagem por 12 horas.',
      '- Evitar sol, sauna e piscina por 48 horas.',
      '- Não espremer nem coçar a pele.',
      '- Lavar o rosto só com água fria ou morna e o sabonete indicado.',
      'Qualquer vermelhidão que não passe em 2 dias, fale com a gente.',
    ].join('\n'),
    produtos: [
      { nome: 'Protetor solar FPS 50', uso: 'Toda manhã. Reaplicar a cada 3 horas se ficar exposta ao sol.' },
      { nome: 'Gel de limpeza suave', uso: 'Manhã e noite, por 30 dias.' },
    ],
  },
  {
    titulo: 'Cuidados após a toxina botulínica',
    texto: [
      'Olá, {{cliente}}! Para o melhor resultado, siga estes cuidados:',
      '- Não deitar por 4 horas.',
      '- Não massagear nem apertar a região tratada por 24 horas.',
      '- Evitar exercício físico, sauna e bebida alcoólica no dia.',
      '- O efeito começa a aparecer entre 3 e 7 dias.',
      'O retorno para avaliação é em 15 dias.',
    ].join('\n'),
    produtos: [],
  },
];
