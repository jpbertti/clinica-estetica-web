// Seções comuns às fichas Facial e Corporal (todas de auto-relato → audience 'cliente').
// Baseadas nos PDFs reais "FICHA DE CONSULTA FACIAL/CORPORAL".

import type { SectionDef } from './types';

export const SECAO_DADOS_PESSOAIS: SectionDef = {
  key: 'dados_pessoais',
  title: 'Dados pessoais',
  audience: 'cliente',
  fields: [
    { key: 'nome', label: 'Nome', type: 'text', fullWidth: true },
    { key: 'data_nascimento', label: 'Data de nascimento', type: 'date' },
    { key: 'celular', label: 'Celular', type: 'text' },
    { key: 'endereco', label: 'Endereço', type: 'text', fullWidth: true },
    { key: 'cep', label: 'CEP', type: 'text' },
    { key: 'cidade', label: 'Cidade', type: 'text' },
    { key: 'profissao', label: 'Profissão', type: 'text' },
    { key: 'indicacao', label: 'Indicação', type: 'text' },
  ],
};

export const SECAO_MOTIVO: SectionDef = {
  key: 'motivo',
  title: 'Motivo da consulta',
  audience: 'cliente',
  fields: [
    { key: 'queixa_principal', label: 'Qual a sua queixa principal?', type: 'textarea', fullWidth: true },
    { key: 'realizou_tratamento', label: 'Realizou algum tratamento para sua queixa?', type: 'boolean_detail', detailLabel: 'Qual?' },
    { key: 'tratamento_quando', label: 'Quando?', type: 'text', showIf: { key: 'realizou_tratamento', equals: true } },
    { key: 'obteve_resultados', label: 'Obteve resultados?', type: 'boolean' },
  ],
};

export const SECAO_MULHER: SectionDef = {
  key: 'mulher',
  title: 'Mulher',
  audience: 'cliente',
  fields: [
    { key: 'dum', label: 'Data da última menstruação', type: 'date' },
    { key: 'ciclo_regular', label: 'Ciclo regular?', type: 'boolean' },
    { key: 'gestacoes', label: 'Gestações?', type: 'boolean' },
    { key: 'gestacoes_qtd', label: 'Quantas?', type: 'number', showIf: { key: 'gestacoes', equals: true } },
    { key: 'anticoncepcional', label: 'Método anticoncepcional', type: 'text', fullWidth: true },
    { key: 'reposicao_hormonal', label: 'Reposição hormonal?', type: 'boolean' },
  ],
};

const ALIMENTOS = [
  'arroz_branco', 'pao_branco', 'arroz_integral', 'tapioca', 'batata_inglesa', 'batata_doce',
  'acucar_refinado', 'adocantes', 'farinha_branca', 'feijao', 'refrigerante', 'sucos_artificiais',
  'margarina', 'manteiga', 'aveia', 'farinha_amendoas', 'legumes', 'frutas', 'verduras', 'carne_vermelha',
];
const ALIMENTO_LABEL: Record<string, string> = {
  arroz_branco: 'Arroz branco', pao_branco: 'Pão branco', arroz_integral: 'Arroz integral', tapioca: 'Tapioca',
  batata_inglesa: 'Batata inglesa', batata_doce: 'Batata doce', acucar_refinado: 'Açúcar refinado',
  adocantes: 'Adoçantes', farinha_branca: 'Farinha branca', feijao: 'Feijão', refrigerante: 'Refrigerante',
  sucos_artificiais: 'Sucos artificiais', margarina: 'Margarina', manteiga: 'Manteiga', aveia: 'Aveia',
  farinha_amendoas: 'F. amêndoas', legumes: 'Legumes', frutas: 'Frutas', verduras: 'Verduras', carne_vermelha: 'Carne vermelha',
};

export const SECAO_HISTORICO_ALIMENTAR: SectionDef = {
  key: 'historico_alimentar',
  title: 'Histórico alimentar',
  audience: 'cliente',
  fields: [
    {
      key: 'alimentos', label: 'Consome regularmente', type: 'checklist', fullWidth: true,
      options: ALIMENTOS.map((v) => ({ value: v, label: ALIMENTO_LABEL[v] })),
    },
    { key: 'alimentar_obs', label: 'Observação', type: 'textarea', fullWidth: true },
    { key: 'doces', label: 'Ingestão de doces?', type: 'boolean_detail', detailLabel: 'Frequência' },
    { key: 'alcool', label: 'Ingestão de bebida alcoólica?', type: 'boolean_detail', detailLabel: 'Frequência' },
    { key: 'agua_dia', label: 'Quantidade de água por dia', type: 'text' },
    { key: 'suplementacao', label: 'Suplementação?', type: 'boolean_detail', detailLabel: 'Qual?' },
  ],
};

export const SECAO_HISTORICO_SAUDE: SectionDef = {
  key: 'historico_saude',
  title: 'Histórico de saúde',
  audience: 'cliente',
  fields: [
    {
      key: 'condicoes', label: 'Condições', type: 'checklist', fullWidth: true,
      options: [
        { value: 'hipertensao', label: 'Hipertensão' },
        { value: 'hipotensao', label: 'Hipotensão' },
        { value: 'hipertireoidismo', label: 'Hipertireoidismo' },
        { value: 'hipotireoidismo', label: 'Hipotireoidismo' },
        { value: 'marcapasso', label: 'Marcapasso' },
        { value: 'diabetes', label: 'Diabetes' },
        { value: 'epilepsia', label: 'Epilepsia' },
        { value: 'trombose', label: 'Trombose' },
        { value: 'varizes', label: 'Varizes' },
      ],
    },
    { key: 'diabetes_tipo', label: 'Tipo de diabetes', type: 'text', showIf: { key: 'condicoes', equals: 'diabetes' } },
    { key: 'portador_metal', label: 'Portador de metal?', type: 'boolean_detail', detailLabel: 'Onde?' },
    { key: 'medicamento', label: 'Uso de algum medicamento?', type: 'boolean_detail', detailLabel: 'Qual?' },
    { key: 'alergias', label: 'Alergias?', type: 'boolean_detail', detailLabel: 'Qual?' },
    { key: 'oncologicos', label: 'Antecedentes oncológicos?', type: 'boolean_detail', detailLabel: 'Qual?' },
    { key: 'cirurgia_recente', label: 'Cirurgia recente (12 meses)?', type: 'boolean_detail', detailLabel: 'Qual?' },
    { key: 'saude_obs', label: 'Observação', type: 'textarea', fullWidth: true },
  ],
};
