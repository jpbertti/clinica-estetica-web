// Recibo do fechamento de comissão em A4 (via window.print). Fica escondido na
// tela (.ficha-print) e só aparece na impressão, como o RelatorioPrint.
import { createPortal } from 'react-dom';
import { COLOR_ACCENT, COLOR_PRIMARY } from '@/theme/tokens';
import { moeda, parseData } from '@/utils/format';
import { useT } from '@/i18n';
import type { FechamentoComissao, ItemComissao } from '@/repositories/comissoes';

export function ReciboComissaoPrint({
  fechamento,
  itens,
  clinicaNome,
  logoUrl,
}: {
  fechamento: FechamentoComissao;
  itens: ItemComissao[];
  clinicaNome?: string | null;
  logoUrl?: string | null;
}) {
  const t = useT();
  const dia = (iso: string) => parseData(iso.slice(0, 10)).toLocaleDateString('pt-BR');
  const th: React.CSSProperties = { textAlign: 'left', padding: '6px 8px', borderBottom: `1px solid ${COLOR_ACCENT}` };
  const td: React.CSSProperties = { padding: '6px 8px', borderBottom: '1px solid #eee' };
  const num: React.CSSProperties = { ...td, textAlign: 'right' };

  return createPortal(
    <div className="ficha-print" style={{ color: '#222', fontFamily: 'Inter, sans-serif' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700, color: COLOR_PRIMARY }}>{t('financeiro.comReciboTitulo')}</div>
          <div style={{ fontSize: 12, color: '#666' }}>
            {t('financeiro.comPeriodoDe', { de: dia(fechamento.inicio), ate: dia(fechamento.fim) })}
          </div>
        </div>
        {logoUrl ? (
          <img src={logoUrl} alt="" style={{ height: 52, objectFit: 'contain' }} />
        ) : (
          <div style={{ fontWeight: 700, color: COLOR_PRIMARY }}>{clinicaNome}</div>
        )}
      </div>

      <p style={{ fontSize: 13, lineHeight: 1.6, marginBottom: 16 }}>
        {t('financeiro.comReciboTexto', {
          profissional: fechamento.profissionalNome ?? '',
          valor: moeda(fechamento.total),
          clinica: clinicaNome ?? '',
          data: dia(fechamento.pagoEm),
          forma: t(`formaPagamento.${fechamento.forma}`),
        })}
      </p>

      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead>
          <tr>
            <th style={th}>{t('financeiro.comData')}</th>
            <th style={th}>{t('financeiro.comItem')}</th>
            <th style={th}>{t('financeiro.comCliente')}</th>
            <th style={{ ...th, textAlign: 'right' }}>{t('financeiro.comBase')}</th>
            <th style={{ ...th, textAlign: 'right' }}>{t('financeiro.comComissao')}</th>
          </tr>
        </thead>
        <tbody>
          {itens.map((i, n) => (
            <tr key={n}>
              <td style={td}>{dia(i.data)}</td>
              <td style={td}>{i.descricao ?? ''}</td>
              <td style={td}>{i.cliente ?? ''}</td>
              <td style={num}>{moeda(i.valorBase)}</td>
              <td style={num}>{moeda(i.comissao)}</td>
            </tr>
          ))}
          <tr>
            <td style={{ ...td, fontWeight: 700 }} colSpan={4}>{t('financeiro.comTotal')}</td>
            <td style={{ ...num, fontWeight: 700 }}>{moeda(fechamento.total)}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ marginTop: 64, display: 'flex', justifyContent: 'space-between', gap: 48, fontSize: 12 }}>
        <div style={{ flex: 1, borderTop: '1px solid #222', paddingTop: 6, textAlign: 'center' }}>{fechamento.profissionalNome}</div>
        <div style={{ flex: 1, borderTop: '1px solid #222', paddingTop: 6, textAlign: 'center' }}>{clinicaNome}</div>
      </div>
    </div>,
    document.body,
  );
}
