// Validação/normalização do schema vindo do banco (JSONB) → FichaSchema seguro,
// e utilidades do editor (geração de key única, fábrica de campos/seções).

import type { FichaSchema, FieldDef, FieldType, SectionDef } from './types';

const FIELD_TYPES: FieldType[] = [
  'text', 'textarea', 'number', 'date', 'boolean', 'boolean_detail',
  'select', 'multiselect', 'checklist', 'table', 'computed',
];

/** Converte texto livre num slug estável para usar como key. */
export function slugify(label: string): string {
  return (label || 'campo')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'campo';
}

/** Gera uma key única dentro do conjunto `usadas`. */
export function uniqueKey(base: string, usadas: Set<string>): string {
  const slug = slugify(base);
  if (!usadas.has(slug)) return slug;
  let i = 2;
  while (usadas.has(`${slug}_${i}`)) i++;
  return `${slug}_${i}`;
}

/** Normaliza um schema desconhecido (JSONB) para a forma segura de FichaSchema. */
export function normalizeSchema(raw: unknown, fallbackTitulo = 'Ficha'): FichaSchema {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const sectionsRaw = Array.isArray(obj.sections) ? obj.sections : [];
  const sections: SectionDef[] = sectionsRaw.map((s) => normalizeSection(s));
  return {
    tipo: (obj.tipo === 'facial' || obj.tipo === 'corporal' ? obj.tipo : 'facial'),
    titulo: typeof obj.titulo === 'string' ? obj.titulo : fallbackTitulo,
    schemaVersao: typeof obj.schemaVersao === 'number' ? obj.schemaVersao : 1,
    sections,
  };
}

function normalizeSection(raw: unknown): SectionDef {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const fieldsRaw = Array.isArray(s.fields) ? s.fields : [];
  return {
    key: typeof s.key === 'string' ? s.key : slugify(String(s.title ?? 'secao')),
    title: typeof s.title === 'string' ? s.title : 'Seção',
    audience: s.audience === 'profissional' ? 'profissional' : 'cliente',
    description: typeof s.description === 'string' ? s.description : undefined,
    fields: fieldsRaw.map((f) => normalizeField(f)),
  };
}

function normalizeField(raw: unknown): FieldDef {
  const f = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const type = (FIELD_TYPES.includes(f.type as FieldType) ? f.type : 'text') as FieldType;
  const out: FieldDef = {
    key: typeof f.key === 'string' ? f.key : slugify(String(f.label ?? 'campo')),
    label: typeof f.label === 'string' ? f.label : 'Campo',
    type,
  };
  if (Array.isArray(f.options)) {
    out.options = f.options
      .filter((o) => o && typeof o === 'object')
      .map((o: any) => ({ value: String(o.value), label: String(o.label ?? o.value) }));
  }
  if (Array.isArray(f.rows)) out.rows = f.rows as FieldDef['rows'];
  if (Array.isArray(f.columns)) out.columns = f.columns as FieldDef['columns'];
  if (typeof f.detailLabel === 'string') out.detailLabel = f.detailLabel;
  if (typeof f.detailKey === 'string') out.detailKey = f.detailKey;
  if (typeof f.computeId === 'string') out.computeId = f.computeId;
  if (Array.isArray(f.dependsOn)) out.dependsOn = (f.dependsOn as unknown[]).map(String);
  if (f.fullWidth === true) out.fullWidth = true;
  if (f.showIf && typeof f.showIf === 'object') out.showIf = f.showIf as FieldDef['showIf'];
  if (typeof f.placeholder === 'string') out.placeholder = f.placeholder;
  if (typeof f.hint === 'string') out.hint = f.hint;
  return out;
}

/** Coleta todas as keys de campo já usadas no schema (para gerar novas únicas). */
export function collectKeys(schema: FichaSchema): Set<string> {
  const keys = new Set<string>();
  for (const s of schema.sections) for (const f of s.fields) keys.add(f.key);
  return keys;
}

export const FIELD_TYPE_LABEL: Record<FieldType, string> = {
  text: 'Texto curto',
  textarea: 'Texto longo',
  number: 'Número',
  date: 'Data',
  boolean: 'Sim / Não',
  boolean_detail: 'Sim / Não + detalhe',
  select: 'Escolha única',
  multiselect: 'Escolha múltipla',
  checklist: 'Lista de marcação',
  table: 'Tabela',
  computed: 'Calculado',
};

/** Tipos que o editor simples permite criar (computed/table só via seed). */
export const EDITABLE_FIELD_TYPES: FieldType[] = [
  'text', 'textarea', 'number', 'date', 'boolean', 'boolean_detail', 'select', 'multiselect', 'checklist',
];

export const hasOptions = (t: FieldType) => t === 'select' || t === 'multiselect' || t === 'checklist';

export function emptyField(label = 'Novo campo', usadas: Set<string>): FieldDef {
  return { key: uniqueKey(label, usadas), label, type: 'text' };
}

export function emptySection(title = 'Nova seção'): SectionDef {
  return { key: slugify(title), title, audience: 'profissional', fields: [] };
}

export function emptySchema(): FichaSchema {
  return { tipo: 'facial', titulo: 'Nova ficha', schemaVersao: 1, sections: [] };
}
