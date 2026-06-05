import { createPortal } from 'react-dom';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';

export interface PrintStat {
  label: string;
  value: string;
}

export interface PrintTable {
  title: string;
  columns: string[];
  rows: (string | number)[][];
  /** Índice da 1ª coluna numérica (alinhada à direita). Default: 1. */
  numericFrom?: number;
}

interface Props {
  titulo: string;
  periodoLabel: string;
  clinicaNome?: string | null;
  logoUrl?: string | null;
  stats?: PrintStat[];
  tables?: PrintTable[];
}

/**
 * Documento A4 genérico para exportar qualquer relatório em PDF (via window.print()).
 * Fica escondido na tela (.ficha-print) e só aparece na impressão — mesmo padrão do
 * ComissaoPrint / fichas / termos.
 */
export function RelatorioPrint({
  titulo,
  periodoLabel,
  clinicaNome,
  logoUrl,
  stats = [],
  tables = [],
}: Props) {
  const th: React.CSSProperties = {
    textAlign: 'right',
    padding: '6px 8px',
    borderBottom: `1px solid ${COLOR_ACCENT}`,
  };
  const td: React.CSSProperties = { textAlign: 'right', padding: '6px 8px', borderBottom: '1px solid #eee' };

  return createPortal(
    <div className="ficha-print" style={{ color: '#222', fontFamily: 'Inter, sans-serif' }}>
      {/* Cabeçalho */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700, color: COLOR_PRIMARY }}>{titulo}</div>
          <div style={{ fontSize: 12, color: '#666' }}>Período: {periodoLabel}</div>
        </div>
        {logoUrl ? (
          <img src={logoUrl} alt="" style={{ height: 52, objectFit: 'contain' }} />
        ) : (
          <div style={{ fontWeight: 700, color: COLOR_PRIMARY }}>{clinicaNome}</div>
        )}
      </div>

      {/* Resumo (KPIs) */}
      {stats.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
          {stats.map((s) => (
            <div
              key={s.label}
              style={{
                flex: '1 1 160px',
                border: `1px solid #eee`,
                borderTop: `2px solid ${COLOR_ACCENT}`,
                borderRadius: 6,
                padding: '8px 10px',
              }}
            >
              <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.5, color: '#888' }}>
                {s.label}
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, color: COLOR_PRIMARY }}>{s.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* Tabelas */}
      {tables.map((t) => {
        const numericFrom = t.numericFrom ?? 1;
        return (
          <div key={t.title} style={{ marginBottom: 20, breakInside: 'avoid' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: COLOR_PRIMARY, marginBottom: 6 }}>{t.title}</div>
            {t.rows.length === 0 ? (
              <div style={{ fontSize: 12, color: '#888' }}>Sem dados no período.</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr>
                    {t.columns.map((c, i) => (
                      <th key={c} style={{ ...th, textAlign: i < numericFrom ? 'left' : 'right' }}>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((row, ri) => (
                    <tr key={ri}>
                      {row.map((cell, ci) => (
                        <td
                          key={ci}
                          style={{
                            ...td,
                            textAlign: ci < numericFrom ? 'left' : 'right',
                            fontWeight: ci < numericFrom ? 600 : 400,
                            color: ci < numericFrom ? COLOR_PRIMARY : '#222',
                          }}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      })}

      <div
        style={{
          marginTop: 24,
          borderTop: `1px solid ${COLOR_ACCENT}`,
          paddingTop: 6,
          fontSize: 10,
          color: '#666',
          textAlign: 'right',
        }}
      >
        {clinicaNome ?? ''} · Emitido em{' '}
        {new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
      </div>
    </div>,
    document.body,
  );
}
