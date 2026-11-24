import { createPortal } from 'react-dom';
import { currency } from '@/utils/format';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';

const FORMA_LABEL: Record<string, string> = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  cartao_credito: 'Cartão de crédito',
  cartao_debito: 'Cartão de débito',
  transferencia: 'Transferência',
  convenio: 'Convênio',
  outro: 'Outro',
};

export interface ReciboData {
  clienteNome: string;
  servicoNome: string;
  valor: number;
  formaPagamento?: string | null;
  data?: string | null; // ISO
  profissionalNome?: string | null;
}

interface Props extends ReciboData {
  clinicaNome?: string | null;
  logoUrl?: string | null;
  endereco?: string | null;
  cidade?: string | null;
  uf?: string | null;
}

function fmtData(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleDateString('pt-BR');
}

/** Recibo simples A4 (portal no body; revelado só na impressão / "Salvar como PDF"). */
export function ReciboPrint({
  clienteNome,
  servicoNome,
  valor,
  formaPagamento,
  data,
  profissionalNome,
  clinicaNome,
  logoUrl,
  endereco,
  cidade,
  uf,
}: Props) {
  const local = [cidade, uf].filter(Boolean).join('/');
  return createPortal(
    <div className="ficha-print" style={{ color: '#222', fontFamily: 'Inter, sans-serif' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 700, color: COLOR_PRIMARY }}>{clinicaNome ?? 'Recibo'}</div>
          {endereco && <div style={{ fontSize: 11, color: '#666' }}>{endereco}</div>}
        </div>
        {logoUrl && <img src={logoUrl} alt="" style={{ height: 56, objectFit: 'contain' }} />}
      </div>

      <div style={{ textAlign: 'center', fontSize: 18, fontWeight: 700, letterSpacing: 2, color: COLOR_PRIMARY, margin: '8px 0 24px' }}>
        RECIBO
      </div>

      <div style={{ fontSize: 14, lineHeight: 2, textAlign: 'justify' }}>
        Recebemos de <strong>{clienteNome}</strong> a quantia de{' '}
        <strong>{currency(valor)}</strong>, referente ao procedimento{' '}
        <strong>{servicoNome}</strong>
        {profissionalNome ? <> realizado por <strong>{profissionalNome}</strong></> : null}
        {formaPagamento ? <>, pago via <strong>{FORMA_LABEL[formaPagamento] ?? formaPagamento}</strong></> : null}.
      </div>

      <table style={{ width: '100%', marginTop: 24, fontSize: 12, borderCollapse: 'collapse' }}>
        <tbody>
          <tr>
            <td style={{ padding: '6px 0', color: '#666' }}>Valor pago</td>
            <td style={{ padding: '6px 0', textAlign: 'right', fontWeight: 700, color: COLOR_PRIMARY }}>{currency(valor)}</td>
          </tr>
          <tr>
            <td style={{ padding: '6px 0', color: '#666' }}>Forma de pagamento</td>
            <td style={{ padding: '6px 0', textAlign: 'right' }}>{formaPagamento ? FORMA_LABEL[formaPagamento] ?? formaPagamento : 'Não informada'}</td>
          </tr>
          <tr>
            <td style={{ padding: '6px 0', color: '#666' }}>Data</td>
            <td style={{ padding: '6px 0', textAlign: 'right' }}>{fmtData(data)}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ marginTop: 16, fontSize: 12, color: '#444' }}>
        {local ? `${local}, ` : ''}{fmtData(data)}.
      </div>

      <div style={{ marginTop: 56, textAlign: 'center' }}>
        <div style={{ borderTop: '1px solid #333', width: 280, margin: '0 auto', paddingTop: 6, fontSize: 12 }}>
          {clinicaNome ?? ''}
        </div>
      </div>

      <div style={{ marginTop: 32, borderTop: `1px solid ${COLOR_ACCENT}`, paddingTop: 6, fontSize: 10, color: '#666', textAlign: 'right' }}>
        Emitido em {new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
      </div>
    </div>,
    document.body,
  );
}
