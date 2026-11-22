// Ficha de Avaliação Corporal — baseada no PDF "FICHA DE CONSULTA CORPORAL".
// Seções 1–5 compartilhadas (cliente); 6 em diante = avaliação técnica.

import type { FichaSchema, SectionDef } from './types';
import {
  SECAO_DADOS_PESSOAIS,
  SECAO_MOTIVO,
  SECAO_MULHER,
  SECAO_HISTORICO_ALIMENTAR,
  SECAO_HISTORICO_SAUDE,
} from './shared-sections';

const grauI_IV = ['I', 'II', 'III', 'IV'].map((v) => ({ value: v, label: v }));
const grauLeveGrave = [
  { value: 'leve', label: 'Leve' },
  { value: 'moderada', label: 'Moderada' },
  { value: 'grave', label: 'Grave' },
];

const SECAO_LIPODISTROFIA: SectionDef = {
  key: 'lipodistrofia',
  title: 'Lipodistrofia',
  audience: 'profissional',
  fields: [
    {
      key: 'biotipo_corporal', label: 'Biotipo corporal', type: 'select',
      options: [{ value: 'ginoide', label: 'Ginóide' }, { value: 'androide', label: 'Andróide' }],
    },
    {
      key: 'gordura', label: 'Gordura', type: 'select',
      options: [{ value: 'compacta', label: 'Compacta' }, { value: 'flacida', label: 'Flácida' }],
    },
    {
      key: 'distribuicao_gordura', label: 'Distribuição da gordura', type: 'select',
      options: [{ value: 'localizada', label: 'Localizada' }, { value: 'generalizada', label: 'Generalizada' }],
    },
    { key: 'lipo_localizacao', label: 'Localização', type: 'text', fullWidth: true },
    { key: 'peso', label: 'Peso (kg)', type: 'number' },
    { key: 'altura', label: 'Altura (m)', type: 'number' },
    { key: 'imc', label: 'IMC', type: 'computed', computeId: 'imc', dependsOn: ['peso', 'altura'] },
    { key: 'imc_classificacao', label: 'Classificação', type: 'computed', computeId: 'imc_classe', dependsOn: ['peso', 'altura'] },
  ],
};

const SECAO_HIDROLIPO: SectionDef = {
  key: 'hidrolipodistrofia',
  title: 'Hidrolipodistrofia ginóide',
  audience: 'profissional',
  fields: [
    {
      key: 'hidro_classificacao', label: 'Classificação', type: 'select',
      options: [
        { value: 'edematosa', label: 'Edematosa' },
        { value: 'flacida', label: 'Flácida' },
        { value: 'compacta', label: 'Compacta' },
      ],
    },
    { key: 'hidro_grau', label: 'Grau', type: 'select', options: grauI_IV },
    {
      key: 'temperatura', label: 'Temperatura', type: 'select',
      options: [{ value: 'fria', label: 'Fria' }, { value: 'quente', label: 'Quente' }],
    },
    { key: 'dor_palpacao', label: 'Presença de dor na palpação?', type: 'boolean' },
    { key: 'hidro_localizacao', label: 'Localização', type: 'text', fullWidth: true },
  ],
};

const SECAO_FLACIDEZ: SectionDef = {
  key: 'flacidez_corporal',
  title: 'Flacidez',
  audience: 'profissional',
  fields: [
    {
      key: 'flacidez_classificacao', label: 'Classificação', type: 'select',
      options: [
        { value: 'tissular', label: 'Tissular' },
        { value: 'muscular', label: 'Muscular' },
        { value: 'mista', label: 'Mista' },
      ],
    },
    { key: 'flacidez_localizacao', label: 'Localização', type: 'text', fullWidth: true },
    { key: 'flacidez_grau', label: 'Grau', type: 'select', options: grauLeveGrave },
  ],
};

const SECAO_ESTRIAS: SectionDef = {
  key: 'estrias',
  title: 'Estrias',
  audience: 'profissional',
  fields: [
    {
      key: 'estrias_cor', label: 'Cor', type: 'select',
      options: [{ value: 'rubra', label: 'Rubra' }, { value: 'alba', label: 'Alba' }],
    },
    {
      key: 'estrias_largura', label: 'Largura', type: 'select',
      options: [{ value: 'fina', label: 'Fina' }, { value: 'larga', label: 'Larga' }],
    },
    { key: 'estrias_localizacao', label: 'Localização', type: 'text', fullWidth: true },
    { key: 'estrias_grau', label: 'Grau', type: 'select', options: grauLeveGrave },
  ],
};

const SECAO_EDEMA: SectionDef = {
  key: 'edema',
  title: 'Edema',
  audience: 'profissional',
  fields: [
    {
      key: 'digito_pressao', label: 'Teste dígito-pressão', type: 'select',
      options: [{ value: 'positivo', label: 'Positivo' }, { value: 'negativo', label: 'Negativo' }],
    },
    { key: 'peso_cansaco_mi', label: 'Sensação de peso ou cansaço nos MI?', type: 'boolean' },
    { key: 'edema_obs', label: 'Observações', type: 'textarea', fullWidth: true },
  ],
};

const SECAO_POSTURAIS: SectionDef = {
  key: 'alteracoes_posturais',
  title: 'Alterações posturais',
  audience: 'profissional',
  fields: [
    {
      key: 'ombros', label: 'Ombros', type: 'select',
      options: [
        { value: 'anteriorizacao', label: 'Anteriorização' },
        { value: 'hiperextensao', label: 'Hiperextensão' },
      ],
    },
    {
      key: 'coluna', label: 'Coluna', type: 'multiselect', fullWidth: true,
      options: [
        { value: 'escoliose_c', label: 'Escoliose em C' },
        { value: 'escoliose_s', label: 'Escoliose em S' },
        { value: 'hipercifose', label: 'Hipercifose' },
        { value: 'hiperlordose', label: 'Hiperlordose' },
      ],
    },
    { key: 'posturais_obs', label: 'Observações', type: 'textarea', fullWidth: true },
  ],
};

const SECAO_HABITOS: SectionDef = {
  key: 'habitos',
  title: 'Hábitos',
  audience: 'cliente',
  fields: [
    {
      key: 'sono', label: 'Sono', type: 'select',
      options: [
        { value: 'otimo', label: 'Ótimo' },
        { value: 'bom', label: 'Bom' },
        { value: 'ruim', label: 'Ruim' },
      ],
    },
    { key: 'fumante', label: 'Fumante?', type: 'boolean' },
    { key: 'roer_unhas', label: 'Roer as unhas?', type: 'boolean' },
    { key: 'hidratar_pele', label: 'Hidratar a pele?', type: 'boolean' },
    { key: 'habitos_obs', label: 'Observações', type: 'textarea', fullWidth: true },
  ],
};

const SECAO_BIOIMPEDANCIA: SectionDef = {
  key: 'bioimpedancia',
  title: 'Bioimpedância',
  audience: 'profissional',
  fields: [
    {
      key: 'bioimpedancia_tabela', label: 'Bioimpedância', type: 'table', fullWidth: true,
      columns: [
        { key: 'resultado', label: 'Resultado', type: 'text' },
        { key: 'referencia', label: 'Referência', type: 'text', readonly: true },
      ],
      rows: [
        { key: 'tgc', label: 'TGC', fixed: { referencia: 'Não se aplica' } },
        { key: 'taxa_muscular', label: 'Taxa muscular', fixed: { referencia: '30% ou mais' } },
        { key: 'gordura_visceral', label: 'Taxa de gordura visceral', fixed: { referencia: 'Até 10' } },
        { key: 'gordura_subcutanea', label: 'Taxa de gordura subcutânea', fixed: { referencia: '20% a 25% do peso' } },
        { key: 'qtd_gordura', label: 'Quantidade de gordura corporal', fixed: { referencia: 'Não se aplica' } },
        { key: 'peso_sem_gordura', label: 'Peso sem gordura', fixed: { referencia: 'Não se aplica' } },
      ],
    },
    {
      key: 'circunferencias_tabela', label: 'Circunferências', type: 'table', fullWidth: true,
      columns: [
        { key: 'resultado', label: 'Resultado', type: 'text' },
        { key: 'referencia', label: 'Referência', type: 'text', readonly: true },
      ],
      rows: [
        { key: 'circ_abdominal', label: 'Circunferência abdominal', fixed: { referencia: 'Até 88cm' } },
        { key: 'circ_quadril', label: 'Circunferência de quadril', fixed: { referencia: 'Até 95cm' } },
        { key: 'cintura_quadril', label: 'Cintura/Quadril', fixed: { referencia: 'Até 0,85' } },
      ],
    },
    { key: 'bioimpedancia_obs', label: 'Observações', type: 'textarea', fullWidth: true },
  ],
};

const SECAO_PERIMETRIA: SectionDef = {
  key: 'perimetria',
  title: 'Perimetria',
  audience: 'profissional',
  fields: [
    {
      key: 'perimetria_tabela', label: 'Medidas (cm)', type: 'table', fullWidth: true,
      columns: [{ key: 'medida', label: 'Medida (cm)', type: 'number' }],
      rows: [
        { key: 'braco_dir', label: 'Braço direito' },
        { key: 'braco_esq', label: 'Braço esquerdo' },
        { key: 'abdomen_sup', label: 'Abdômen superior' },
        { key: 'circ_umbilical', label: 'Circunferência umbilical' },
        { key: 'abdomen_inf_1', label: 'Abdômen inferior I' },
        { key: 'abdomen_inf_2', label: 'Abdômen inferior II' },
        { key: 'busto', label: 'Busto' },
        { key: 'dorso', label: 'Dorso' },
        { key: 'quadril', label: 'Quadril' },
        { key: 'coxa_dir', label: 'Coxa direita' },
        { key: 'coxa_esq', label: 'Coxa esquerda' },
        { key: 'joelho', label: 'Joelho' },
      ],
    },
  ],
};

export const FICHA_CORPORAL: FichaSchema = {
  tipo: 'corporal',
  titulo: 'Ficha de Consulta Corporal',
  schemaVersao: 1,
  sections: [
    SECAO_DADOS_PESSOAIS,
    SECAO_MOTIVO,
    SECAO_MULHER,
    SECAO_HISTORICO_ALIMENTAR,
    SECAO_HISTORICO_SAUDE,
    SECAO_LIPODISTROFIA,
    SECAO_HIDROLIPO,
    SECAO_FLACIDEZ,
    SECAO_ESTRIAS,
    SECAO_EDEMA,
    SECAO_POSTURAIS,
    SECAO_HABITOS,
    SECAO_BIOIMPEDANCIA,
    SECAO_PERIMETRIA,
  ],
};
