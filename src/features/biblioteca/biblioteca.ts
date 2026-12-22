/**
 * Biblioteca de imagens do Lembrê: ícones de categoria e fotos de serviço/pacote
 * prontas, servidas pela própria Vercel (`public/icons/...`, WebP). A clínica
 * escolhe uma e o banco guarda só o caminho (ex.: `/icons/imagens-servicos/melasma.webp`),
 * que o `<img>` usa direto. Os nomes dos arquivos não mudam: categorias e serviços
 * já salvos dependem deles. A lista é fixa porque o navegador não lê a pasta;
 * `biblioteca.test.ts` confere que ela bate com os arquivos.
 */

export interface ItemBiblioteca {
  /** Nome do arquivo, sem a extensão `.webp`. */
  arquivo: string;
  /** Nome mostrado e usado na busca. */
  nome: string;
}

export const PASTA_ICONES_CATEGORIA = '/icons/icones-categorias';
export const PASTA_IMAGENS_SERVICO = '/icons/imagens-servicos';

export const ICONES_CATEGORIA: ItemBiblioteca[] = [
  { arquivo: 'limpeza-facial', nome: 'Limpeza facial' },
  { arquivo: 'limpeza-facial-lupa', nome: 'Limpeza facial com lupa' },
  { arquivo: 'limpeza-facial-mascara', nome: 'Limpeza facial com máscara' },
  { arquivo: 'limpeza-facial-poros', nome: 'Limpeza de poros' },
  { arquivo: 'limpeza-com-espatula', nome: 'Limpeza com espátula' },
  { arquivo: 'aplicacao-facial-pincel', nome: 'Aplicação facial com pincel' },
  { arquivo: 'aplicacao-serum', nome: 'Aplicação de sérum' },
  { arquivo: 'mascara-facial', nome: 'Máscara facial' },
  { arquivo: 'mascara-facial-verde', nome: 'Máscara facial verde' },
  { arquivo: 'creme-facial', nome: 'Creme facial' },
  { arquivo: 'creme-esfoliante', nome: 'Creme esfoliante' },
  { arquivo: 'creme-esfoliante-aberto', nome: 'Creme esfoliante aberto' },
  { arquivo: 'esfoliacao-creme', nome: 'Esfoliação' },
  { arquivo: 'serum', nome: 'Sérum' },
  { arquivo: 'serum-facial', nome: 'Sérum facial' },
  { arquivo: 'gota-dagua', nome: "Gota d'água (hidratação)" },
  { arquivo: 'peeling', nome: 'Peeling' },
  { arquivo: 'lifting-facial', nome: 'Lifting facial' },
  { arquivo: 'rejuvenescimento', nome: 'Rejuvenescimento' },
  { arquivo: 'brilho', nome: 'Brilho' },
  { arquivo: 'microagulhamento', nome: 'Microagulhamento' },
  { arquivo: 'microagulhamento-1', nome: 'Microagulhamento (aparelho)' },
  { arquivo: 'microagulhamento-2', nome: 'Microagulhamento (caneta)' },
  { arquivo: 'microagulhamento-rosto', nome: 'Microagulhamento no rosto' },
  { arquivo: 'microagulhamento-rosto-1', nome: 'Microagulhamento no rosto (detalhe)' },
  { arquivo: 'procedimento-injetavel', nome: 'Procedimento injetável' },
  { arquivo: 'laser-estetico', nome: 'Laser estético' },
  { arquivo: 'radiofrequencia', nome: 'Radiofrequência' },
  { arquivo: 'ultrassom-facial', nome: 'Ultrassom facial' },
  { arquivo: 'ultrassom-painel', nome: 'Ultrassom (aparelho)' },
  { arquivo: 'corporal-silhueta', nome: 'Corporal (silhueta)' },
  { arquivo: 'corporal-frente', nome: 'Corporal (frente)' },
  { arquivo: 'corporal-contorno', nome: 'Contorno corporal' },
  { arquivo: 'modelagem-corporal', nome: 'Modelagem corporal' },
  { arquivo: 'tratamento-celulite', nome: 'Tratamento de celulite' },
  { arquivo: 'depilacao', nome: 'Depilação' },
  { arquivo: 'manicure', nome: 'Manicure' },
  { arquivo: 'pedicure', nome: 'Pedicure' },
  { arquivo: 'hidratacao-das-maos', nome: 'Hidratação das mãos' },
  { arquivo: 'pincel', nome: 'Maquiagem (pincel)' },
  { arquivo: 'tesoura', nome: 'Cabelo (tesoura)' },
  { arquivo: 'spa-relaxamento', nome: 'Spa e relaxamento' },
  { arquivo: 'spa-pedras', nome: 'Spa com pedras' },
  { arquivo: 'spa-pedras-lotus', nome: 'Spa com pedras e lótus' },
  { arquivo: 'kit-spa', nome: 'Kit spa' },
  { arquivo: 'saude-e-seguranca', nome: 'Saúde e segurança' },
  { arquivo: 'ficha-avaliacao', nome: 'Ficha de avaliação' },
  { arquivo: 'avaliacoes', nome: 'Avaliações' },
  { arquivo: 'favorito', nome: 'Favorito' },
  { arquivo: 'categorias-pasta', nome: 'Pasta (geral)' },
];

export const IMAGENS_SERVICO: ItemBiblioteca[] = [
  { arquivo: 'limpeza-de-pele', nome: 'Limpeza de pele' },
  { arquivo: 'hidratacao-facial', nome: 'Hidratação facial' },
  { arquivo: 'revitalizacao-facial', nome: 'Revitalização facial' },
  { arquivo: 'revitalizacao-labial', nome: 'Revitalização labial' },
  { arquivo: 'peeling-quimico', nome: 'Peeling químico' },
  { arquivo: 'microagulhamento', nome: 'Microagulhamento' },
  { arquivo: 'tratamento-acne', nome: 'Tratamento de acne' },
  { arquivo: 'melasma', nome: 'Melasma' },
  { arquivo: 'radiofrequencia', nome: 'Radiofrequência' },
  { arquivo: 'ultrassom-estetico', nome: 'Ultrassom estético' },
  { arquivo: 'criolipolise', nome: 'Criolipólise' },
  { arquivo: 'gordura-localizada', nome: 'Gordura localizada' },
  { arquivo: 'tratamento-celulite', nome: 'Tratamento de celulite' },
  { arquivo: 'drenagem-linfatica', nome: 'Drenagem linfática' },
  { arquivo: 'massagem-relaxante', nome: 'Massagem relaxante' },
  { arquivo: 'massagem-terapeutica', nome: 'Massagem terapêutica' },
  { arquivo: 'depilacao-laser', nome: 'Depilação a laser' },
  { arquivo: 'design-sobrancelhas', nome: 'Design de sobrancelhas' },
  { arquivo: 'micropigmentacao', nome: 'Micropigmentação' },
];

export const caminhoIconeCategoria = (arquivo: string) => `${PASTA_ICONES_CATEGORIA}/${arquivo}.webp`;
export const caminhoImagemServico = (arquivo: string) => `${PASTA_IMAGENS_SERVICO}/${arquivo}.webp`;

/** O valor salvo aponta para uma imagem da biblioteca? (caminho do próprio site) */
export const ehDaBiblioteca = (v: string | null | undefined): boolean =>
  !!v && /^\/icons\/[a-z0-9-]+\/[a-z0-9-]+\.webp$/.test(v.trim());

const semAcento = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Filtra pelo nome, sem diferenciar acento nem maiúscula ("hidratacao" acha "Hidratação"). */
export function buscarNaBiblioteca(itens: ItemBiblioteca[], termo: string): ItemBiblioteca[] {
  const palavras = semAcento(termo).split(/\s+/).filter(Boolean);
  if (palavras.length === 0) return itens;
  return itens.filter((i) => {
    const alvo = `${semAcento(i.nome)} ${i.arquivo}`;
    return palavras.every((p) => alvo.includes(p));
  });
}
