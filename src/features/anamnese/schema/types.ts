// Tipos do schema declarativo das fichas de anamnese.
// A estrutura das fichas (seções → campos) é descrita aqui em TS; as respostas
// são salvas como JSONB no banco. Um renderizador genérico monta o formulário.

export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'date'
  | 'boolean' // sim/não
  | 'boolean_detail' // sim/não + texto condicional quando "sim"
  | 'select' // uma opção
  | 'multiselect' // várias opções (chips)
  | 'checklist' // grupo de checkboxes
  | 'table' // linhas × colunas
  | 'computed'; // derivado, somente leitura (ex: IMC)

/** Quem é responsável por preencher a seção. */
export type FichaAudience = 'cliente' | 'profissional';

export type FichaTipo = 'facial' | 'corporal';

export interface OptionDef {
  value: string;
  label: string;
}

export interface ColumnDef {
  key: string;
  label: string;
  type?: 'text' | 'number';
  /** Coluna apenas de referência (não editável) — ex: valores de referência. */
  readonly?: boolean;
}

export interface RowDef {
  key: string;
  label: string;
  /** Valor fixo por coluna readonly (ex: referência), keyed por column.key. */
  fixed?: Record<string, string>;
}

export interface FieldDef {
  /** Chave estável no JSONB — NUNCA renomear depois de em produção. */
  key: string;
  label: string;
  type: FieldType;
  /** select / multiselect / checklist */
  options?: OptionDef[];
  /** boolean_detail: rótulo do campo de texto condicional ("Qual?", "Região", ...) */
  detailLabel?: string;
  /** boolean_detail: chave do detalhe (default `${key}_detalhe`) */
  detailKey?: string;
  /** table */
  rows?: RowDef[];
  columns?: ColumnDef[];
  /** computed: id da função em utils/computed.ts */
  computeId?: string;
  /** computed: chaves que disparam recálculo */
  dependsOn?: string[];
  /** ocupa a linha inteira do grid (textarea, checklist, table) */
  fullWidth?: boolean;
  /** mostra o campo só quando outra chave casar (igualdade ou "contém" se array) */
  showIf?: { key: string; equals: unknown };
  placeholder?: string;
  hint?: string;
}

export interface SectionDef {
  key: string;
  title: string;
  audience: FichaAudience;
  description?: string;
  fields: FieldDef[];
}

export interface FichaSchema {
  tipo: FichaTipo;
  titulo: string;
  schemaVersao: number;
  sections: SectionDef[];
}

/** Valor de um campo boolean_detail. */
export interface BooleanDetailValue {
  sim: boolean | null;
  detalhe?: string;
}

/** Valor de um campo table: { [rowKey]: { [colKey]: string } }. */
export type TableValue = Record<string, Record<string, string>>;
