// Ficha de Avaliação Facial — baseada no PDF "FICHA DE CONSULTA FACIAL".
// Seções 1–5 são compartilhadas (auto-relato do cliente); 6 em diante são a
// avaliação técnica do profissional.

import type { FichaSchema, SectionDef } from './types';
import {
  SECAO_DADOS_PESSOAIS,
  SECAO_MOTIVO,
  SECAO_MULHER,
  SECAO_HISTORICO_ALIMENTAR,
  SECAO_HISTORICO_SAUDE,
} from './shared-sections';

const simNao = (label: string, key: string) =>
  ({ key, label, type: 'boolean' as const });

// Item com Sim/Não + "Região" (padrão repetido em manchas, envelhecimento, etc.)
const comRegiao = (key: string, label: string) =>
  ({ key, label, type: 'boolean_detail' as const, detailLabel: 'Região' });

const SECAO_CUIDADOS: SectionDef = {
  key: 'historico_cuidados',
  title: 'Histórico de cuidados',
  audience: 'cliente',
  fields: [
    { key: 'lava_rosto', label: 'Lava o rosto quantas vezes ao dia?', type: 'text' },
    { key: 'tonico', label: 'Faz uso de tônico facial?', type: 'boolean_detail', detailLabel: 'Frequência' },
    { key: 'protetor_solar', label: 'Faz uso de protetor solar?', type: 'boolean_detail', detailLabel: 'Frequência' },
    { key: 'produto_noturno', label: 'Faz uso de algum produto noturno?', type: 'boolean_detail', detailLabel: 'Frequência' },
    { key: 'acido', label: 'Faz uso de algum ácido?', type: 'boolean_detail', detailLabel: 'Qual?' },
    { key: 'maquiagem', label: 'Faz uso de maquiagem?', type: 'boolean_detail', detailLabel: 'Frequência' },
    {
      key: 'pele_ao_acordar', label: 'Ao acordar, sente sua pele', type: 'select',
      options: [{ value: 'seca', label: 'Seca' }, { value: 'oleosa', label: 'Oleosa' }],
    },
    { key: 'cuidados_obs', label: 'Observação', type: 'textarea', fullWidth: true },
  ],
};

const SECAO_CONDICOES_PELE: SectionDef = {
  key: 'condicoes_pele',
  title: 'Condições da pele',
  audience: 'profissional',
  fields: [
    {
      key: 'biotipo', label: 'Biotipo cutâneo', type: 'select',
      options: [
        { value: 'lipidica', label: 'Lipídica' },
        { value: 'mista', label: 'Mista' },
        { value: 'alipidica', label: 'Alipídica' },
      ],
    },
    {
      key: 'fototipo', label: 'Fototipo cutâneo', type: 'select',
      options: ['I', 'II', 'III', 'IV', 'V'].map((v) => ({ value: v, label: v })),
    },
    {
      key: 'estado_cutaneo', label: 'Estado cutâneo', type: 'multiselect', fullWidth: true,
      options: [
        { value: 'normal', label: 'Normal' },
        { value: 'desidratado', label: 'Desidratado' },
        { value: 'sensibilizado', label: 'Sensibilizado' },
        { value: 'acneica', label: 'Acneica' },
        { value: 'seborreico', label: 'Seborreico' },
      ],
    },
    {
      key: 'textura', label: 'Textura', type: 'select',
      options: [{ value: 'lisa', label: 'Lisa' }, { value: 'aspera', label: 'Áspera' }],
    },
    {
      key: 'espessura', label: 'Espessura', type: 'select',
      options: [
        { value: 'muito_fina', label: 'Muito fina' },
        { value: 'fina', label: 'Fina' },
        { value: 'espessa', label: 'Espessa' },
      ],
    },
    {
      key: 'ostios', label: 'Óstios', type: 'select', fullWidth: true,
      options: [
        { value: 'dilatados_face', label: 'Dilatados em toda a face' },
        { value: 'dilatados_zona_t', label: 'Dilatados na zona T' },
        { value: 'contraidos', label: 'Contraídos' },
      ],
    },
    { key: 'milium', label: 'Milium?', type: 'boolean_detail', detailLabel: 'Região' },
    { key: 'pele_obs', label: 'Observação', type: 'textarea', fullWidth: true },
  ],
};

const SECAO_ACNE: SectionDef = {
  key: 'acne',
  title: 'Acne',
  audience: 'profissional',
  fields: [
    {
      key: 'acne_tipos', label: 'Tipos', type: 'checklist', fullWidth: true,
      options: [
        { value: 'papula', label: 'Pápula' },
        { value: 'pustula', label: 'Pústula' },
        { value: 'comedao', label: 'Comedão' },
      ],
    },
    {
      key: 'acne_grau', label: 'Grau', type: 'select',
      options: ['I', 'II', 'III', 'IV', 'V'].map((v) => ({ value: v, label: v })),
    },
    { key: 'acne_cicatriz', label: 'Cicatriz de acne?', type: 'boolean_detail', detailLabel: 'Região' },
  ],
};

const SECAO_MANCHAS: SectionDef = {
  key: 'manchas',
  title: 'Manchas',
  audience: 'profissional',
  fields: [
    comRegiao('hipercromia', 'Hipercromia?'),
    comRegiao('hipocromia', 'Hipocromia?'),
    comRegiao('melanose_solar', 'Melanose solar?'),
  ],
};

const SECAO_ENVELHECIMENTO: SectionDef = {
  key: 'envelhecimento',
  title: 'Envelhecimento',
  audience: 'profissional',
  fields: [
    comRegiao('rugas_dinamicas', 'Rugas dinâmicas?'),
    comRegiao('rugas_estaticas', 'Rugas estáticas?'),
    simNao('Sulcos?', 'sulcos'),
    comRegiao('flacidez', 'Flacidez?'),
    { key: 'envelhecimento_obs', label: 'Observação', type: 'textarea', fullWidth: true },
  ],
};

const SECAO_OUTRAS: SectionDef = {
  key: 'outras_alteracoes',
  title: 'Outras alterações',
  audience: 'profissional',
  fields: [
    comRegiao('telangiectasia', 'Telangiectasia?'),
    comRegiao('rosacea', 'Rosácea?'),
    comRegiao('herpes', 'Herpes?'),
    comRegiao('verrugas', 'Verrugas?'),
    comRegiao('efelides', 'Efélides?'),
    comRegiao('xantelasma', 'Xantelasma?'),
  ],
};

export const FICHA_FACIAL: FichaSchema = {
  tipo: 'facial',
  titulo: 'Ficha de Consulta Facial',
  schemaVersao: 1,
  sections: [
    SECAO_DADOS_PESSOAIS,
    SECAO_MOTIVO,
    SECAO_MULHER,
    SECAO_HISTORICO_ALIMENTAR,
    SECAO_HISTORICO_SAUDE,
    SECAO_CUIDADOS,
    SECAO_CONDICOES_PELE,
    SECAO_ACNE,
    SECAO_MANCHAS,
    SECAO_ENVELHECIMENTO,
    SECAO_OUTRAS,
  ],
};
