import { createPortal } from 'react-dom';
import type { CommissionLineRow } from '@/repositories/reports';
import { currency } from '@/utils/format';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';

interface Props {
  lines: CommissionLineRow[];
  periodoLabel: string;
  clinicaNome?: string | null;
  logoUrl?: string | null;
  titulo?: string;
  quantidadeLabel?: string;
}

const fmtDM = (iso: string) => {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
};

/** Documento A4 de fechamento de comissão (linhas por profissional + % e período). */
export function ComissaoPrint({
  lines,
  periodoLabel,
  clinicaNome,
  logoUrl,
  titulo = 'Fechamento de Comissões',
  quantidadeLabel = 'Atendimentos',
}: Props) {
  const totalFat = lines.reduce((a, r) => a + r.faturamento, 0);
  const totalCom = lines.reduce((a, r) => a + r.comissao, 0);
  const totalQtd = lines.reduce((a, r) => a + r.quantidade, 0);
  const th: React.CSSProperties = { textAlign: 'right', padding: '6px 8px', borderBottom: `1px solid ${COLOR_ACCENT}` };
  const td: React.CSSProperties = { textAlign: 'right', padding: '6px 8px', borderBottom: '1px solid #eee' };

  return createPortal(
    <div className="ficha-print" style={{ color: '#222', fontFamily: 'Inter, sans-serif' }}>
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

      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead>
          <tr>
            <th style={{ ...th, textAlign: 'left' }}>Profissional</th>
            <th style={th}>{quantidadeLabel}</th>
            <th style={th}>Faturamento</th>
            <th style={th}>Comissão</th>
            <th style={th}>% sobre fat.</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((r, i) => (
            <tr key={`${r.profissionalId}-${r.percentual}-${i}`}>
              <td style={{ ...td, textAlign: 'left', fontWeight: 600, color: COLOR_PRIMARY }}>{r.profissionalNome}</td>
              <td style={td}>{r.quantidade}</td>
              <td style={td}>{currency(r.faturamento)}</td>
              <td style={{ ...td, fontWeight: 700 }}>{currency(r.comissao)}</td>
              <td style={td}>
                {r.percentual.toFixed(1)}%
                <span style={{ color: '#888' }}> ({fmtDM(r.dataInicio)} a {fmtDM(r.dataFim)})</span>
              </td>
            </tr>
          ))}
          <tr style={{ fontWeight: 700 }}>
            <td style={{ ...td, textAlign: 'left', color: COLOR_PRIMARY }}>Total</td>
            <td style={td}>{totalQtd}</td>
            <td style={td}>{currency(totalFat)}</td>
            <td style={td}>{currency(totalCom)}</td>
            <td style={td}>{totalFat > 0 ? `${((totalCom / totalFat) * 100).toFixed(1)}%` : '0%'}</td>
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
