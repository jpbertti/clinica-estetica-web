import { createPortal } from 'react-dom';
import type { BooleanDetailValue, FichaSchema, FieldDef, TableValue } from '../schema/types';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';

interface Props {
  schema: FichaSchema;
  values: Record<string, unknown>;
  clinicaNome?: string | null;
  logoUrl?: string | null;
  clienteNome?: string | null;
  /** Data/hora de criação da ficha (ISO) — exibida no rodapé da impressão. */
  criadoEm?: string | null;
}

function formatDataHora(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** Layout A4 fiel ao PDF original (cabeçalho, barras douradas, 2 colunas).
 *  Renderizado via portal no body, escondido na tela e revelado só na impressão. */
export function FichaPrint({ schema, values, clinicaNome, logoUrl, clienteNome, criadoEm }: Props) {
  const criadoLabel = formatDataHora(criadoEm);
  const impressoLabel = formatDataHora(null);
  return createPortal(
    <div className="ficha-print" style={{ color: '#222', fontFamily: 'Inter, sans-serif' }}>
      {/* Cabeçalho */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 700, color: COLOR_PRIMARY, letterSpacing: 1 }}>
            FICHA DE CONSULTA
          </div>
          <div
            style={{
              display: 'inline-block', marginTop: 4, padding: '2px 14px', background: COLOR_ACCENT,
              color: '#fff', fontWeight: 700, fontSize: 16, letterSpacing: 2, textTransform: 'uppercase',
            }}
          >
            {schema.tipo === 'facial' ? 'Facial' : 'Corporal'}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          {logoUrl ? (
            <img src={logoUrl} alt="" style={{ height: 56, objectFit: 'contain' }} />
          ) : (
            <div style={{ fontWeight: 700, color: COLOR_PRIMARY }}>{clinicaNome}</div>
          )}
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 12 }}>
        <span><strong>Cliente:</strong> {clienteNome ?? 'Não informado'}</span>
        <span><strong>Criada em:</strong> {criadoLabel}</span>
      </div>

      {schema.sections.map((section) => (
        <div key={section.key} style={{ marginBottom: 12, breakInside: 'avoid' }}>
          <div
            style={{
              background: COLOR_ACCENT, color: '#fff', fontWeight: 700, fontSize: 12,
              textTransform: 'uppercase', letterSpacing: 1, padding: '3px 10px', marginBottom: 6,
            }}
          >
            {section.title}
          </div>
          <div style={{ columnCount: 2, columnGap: 24 }}>
            {section.fields.map((field) => (
              <div key={field.key} style={{ breakInside: 'avoid', marginBottom: 4, fontSize: 11 }}>
                <strong>{field.label}:</strong>{' '}
                <span>{formatValue(field, values)}</span>
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* Rodapé: data/hora de criação e de impressão */}
      <div
        style={{
          marginTop: 18, borderTop: `1px solid ${COLOR_ACCENT}`, paddingTop: 6,
          display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#666',
        }}
      >
        <span>{clinicaNome ?? ''}</span>
        <span>Criada em {criadoLabel} · Impressa em {impressoLabel}</span>
      </div>
    </div>,
    document.body
  );
}

function formatValue(field: FieldDef, values: Record<string, unknown>): string {
  const v = values[field.key];
  switch (field.type) {
    case 'boolean':
      return v === true ? 'Sim' : v === false ? 'Não' : 'Não informado';
    case 'boolean_detail': {
      const bd = (v as BooleanDetailValue) ?? { sim: null };
      if (bd.sim == null) return 'Não informado';
      const det = values[field.detailKey ?? `${field.key}_detalhe`] as string | undefined;
      return bd.sim ? `Sim${det ? `: ${det}` : ''}` : 'Não';
    }
    case 'select': {
      const opt = field.options?.find((o) => o.value === v);
      return opt?.label ?? 'Não informado';
    }
    case 'multiselect':
    case 'checklist': {
      const arr = (v as string[]) ?? [];
      if (!arr.length) return 'Não informado';
      return arr
        .map((val) => field.options?.find((o) => o.value === val)?.label ?? val)
        .join(', ');
    }
    case 'table': {
      const data = (v as TableValue) ?? {};
      const parts: string[] = [];
      for (const row of field.rows ?? []) {
        const cells = (field.columns ?? [])
          .map((c) => {
            const cell = row.fixed?.[c.key] ?? data[row.key]?.[c.key] ?? '';
            return cell ? `${c.label}: ${cell}` : '';
          })
          .filter(Boolean)
          .join(' · ');
        if (cells) parts.push(`${row.label} (${cells})`);
      }
      return parts.length ? parts.join('; ') : 'Não informado';
    }
    default:
      return v == null || v === '' ? 'Não informado' : String(v);
  }
}
