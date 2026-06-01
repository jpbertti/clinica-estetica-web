import { createPortal } from 'react-dom';
import type { CommissionByProfRow } from '@/repositories/reports';
import { currency } from '@/utils/format';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';

interface Props {
  rows: CommissionByProfRow[];
  periodoLabel: string;
  clinicaNome?: string | null;
  logoUrl?: string | null;
}

/** Documento A4 de fechamento de comissão por profissional (impressão / PDF via navegador). */
export function ComissaoPrint({ rows, periodoLabel, clinicaNome, logoUrl }: Props) {
  const totalFat = rows.reduce((a, r) => a + r.faturamento, 0);
  const totalCom = rows.reduce((a, r) => a + r.comissao, 0);
  const totalAtd = rows.reduce((a, r) => a + r.atendimentos, 0);
  const th: React.CSSProperties = { textAlign: 'right', padding: '6px 8px', borderBottom: `1px solid ${COLOR_ACCENT}` };
  const td: React.CSSProperties = { textAlign: 'right', padding: '6px 8px', borderBottom: '1px solid #eee' };

  return createPortal(
    <div className="ficha-print" style={{ color: '#222', fontFamily: 'Inter, sans-serif' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700, color: COLOR_PRIMARY }}>Fechamento de Comissões</div>
          <div style={{ fontSize: 12, color: '#666' }}>Período: {periodoLabel}</div>
        </div>
        {logoUrl ? (
          <img src={logoUrl} alt="" style={{ height: 52, objectFit: 'contain' }} />
        ) : (
          <div style={{ fontWeight: 700, color: COLOR_PRIMARY }}>{clinicaNome}</div>
        )}
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead>
          <tr>
            <th style={{ ...th, textAlign: 'left' }}>Profissional</th>
            <th style={th}>Atendimentos</th>
            <th style={th}>Faturamento</th>
            <th style={th}>Comissão</th>
            <th style={th}>% sobre fat.</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.profissionalId}>
              <td style={{ ...td, textAlign: 'left', fontWeight: 600, color: COLOR_PRIMARY }}>{r.profissionalNome}</td>
              <td style={td}>{r.atendimentos}</td>
              <td style={td}>{currency(r.faturamento)}</td>
              <td style={{ ...td, fontWeight: 700 }}>{currency(r.comissao)}</td>
              <td style={td}>{r.faturamento > 0 ? `${((r.comissao / r.faturamento) * 100).toFixed(1)}%` : '—'}</td>
            </tr>
          ))}
          <tr style={{ fontWeight: 700 }}>
            <td style={{ ...td, textAlign: 'left', color: COLOR_PRIMARY }}>Total</td>
            <td style={td}>{totalAtd}</td>
            <td style={td}>{currency(totalFat)}</td>
            <td style={td}>{currency(totalCom)}</td>
            <td style={td}>{totalFat > 0 ? `${((totalCom / totalFat) * 100).toFixed(1)}%` : '—'}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ marginTop: 48, display: 'flex', gap: 48, fontSize: 11, color: '#444' }}>
        <div style={{ flex: 1, borderTop: '1px solid #333', paddingTop: 4 }}>Responsável pela clínica</div>
        <div style={{ flex: 1, borderTop: '1px solid #333', paddingTop: 4 }}>Profissional</div>
      </div>

      <div style={{ marginTop: 24, borderTop: `1px solid ${COLOR_ACCENT}`, paddingTop: 6, fontSize: 10, color: '#666', textAlign: 'right' }}>
        {clinicaNome ?? ''} · Emitido em {new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
      </div>
    </div>,
    document.body,
  );
}
