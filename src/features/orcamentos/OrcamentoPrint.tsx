// Orçamento em A4 (via window.print), no layout do recibo de comissão. Fica
// escondido na tela (.ficha-print) e só aparece na impressão. Mostra o que a
// cliente vê: sem a nota interna.
import { createPortal } from 'react-dom';
import { COLOR_ACCENT, COLOR_PRIMARY } from '@/theme/tokens';
import { moeda, parseData } from '@/utils/format';
import { useT } from '@/i18n';
import type { OrcamentoDetalhe } from '@/repositories/orcamentos';
import { rotuloQuantidade } from './ItensOrcamento';
import { tituloItens, valorSinal } from './orcamentos';

export function OrcamentoPrint({
  orcamento: o,
  clinicaNome,
  logoUrl,
}: {
  orcamento: OrcamentoDetalhe;
  clinicaNome?: string | null;
  logoUrl?: string | null;
}) {
  const t = useT();
  const dia = (iso: string) => parseData(iso.slice(0, 10)).toLocaleDateString('pt-BR');
  const th: React.CSSProperties = { textAlign: 'left', padding: '6px 8px', borderBottom: `1px solid ${COLOR_ACCENT}` };
  const td: React.CSSProperties = { padding: '6px 8px', borderBottom: '1px solid #eee', verticalAlign: 'top' };
  const num: React.CSSProperties = { ...td, textAlign: 'right', whiteSpace: 'nowrap' };
  const desconto = Math.round((o.subtotal - o.total) * 100) / 100;
  const sinal = valorSinal(o.total, o.sinalPercentual);

  return createPortal(
    <div className="ficha-print" style={{ color: '#222', fontFamily: 'Inter, sans-serif' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700, color: COLOR_PRIMARY }}>{t('orcamento.printTitulo')}</div>
          <div style={{ fontSize: 12, color: '#666' }}>
            {t('orcamento.printPara', { cliente: o.clienteNome })}
            {o.profissionalNome ? ` · ${t('orcamento.printResponsavel', { nome: o.profissionalNome })}` : ''}
          </div>
          <div style={{ fontSize: 12, color: '#666' }}>
            {t('orcamento.printValidade', { data: dia(o.validade) })}
          </div>
        </div>
        {logoUrl ? (
          <img src={logoUrl} alt="" loading="eager" decoding="async" style={{ height: 52, objectFit: 'contain' }} />
        ) : (
          <div style={{ fontWeight: 700, color: COLOR_PRIMARY }}>{clinicaNome}</div>
        )}
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead>
          <tr>
            <th style={th}>{t(tituloItens(o.itens))}</th>
            <th style={th}>{t('orcamento.printQuantidade')}</th>
            <th style={{ ...th, textAlign: 'right' }}>{t('orcamento.printValor')}</th>
          </tr>
        </thead>
        <tbody>
          {o.itens.map((i) => (
            <tr key={i.id}>
              <td style={td}>
                {i.nome}
                {i.tipo === 'pacote' && i.servicos.length > 0 && (
                  <div style={{ color: '#666' }}>
                    {i.servicos.map((s) => `${s.nome} (${rotuloQuantidade(t, 'servico', s.sessoes)})`).join(', ')}
                  </div>
                )}
              </td>
              <td style={td}>{rotuloQuantidade(t, i.tipo, i.quantidade)}</td>
              <td style={num}>{moeda(i.valorBruto)}</td>
            </tr>
          ))}
          {desconto > 0 && (
            <tr>
              <td style={td} colSpan={2}>
                {o.descontoTipo === 'percentual'
                  ? t('orcamento.descontoPct', { pct: String(o.descontoValor).replace('.', ',') })
                  : t('orcamento.desconto')}
              </td>
              <td style={num}>- {moeda(desconto)}</td>
            </tr>
          )}
          <tr>
            <td style={{ ...td, fontWeight: 700 }} colSpan={2}>{t('orcamento.total')}</td>
            <td style={{ ...num, fontWeight: 700 }}>{moeda(o.total)}</td>
          </tr>
          {sinal != null && (
            <tr>
              <td style={td} colSpan={2}>{t('orcamento.sinalDe', { pct: o.sinalPercentual ?? 0 })}</td>
              <td style={num}>{moeda(sinal)}</td>
            </tr>
          )}
        </tbody>
      </table>

      {o.observacoes && (
        <p style={{ fontSize: 12, lineHeight: 1.6, marginTop: 16, whiteSpace: 'pre-line' }}>{o.observacoes}</p>
      )}

      {o.aceiteNome && o.respondidoEm && (
        <p style={{ fontSize: 12, marginTop: 16 }}>
          {t('orcamento.printAceite', { nome: o.aceiteNome, data: dia(o.respondidoEm) })}
        </p>
      )}

      <div style={{ marginTop: 64, display: 'flex', justifyContent: 'space-between', gap: 48, fontSize: 12 }}>
        <div style={{ flex: 1, borderTop: '1px solid #222', paddingTop: 6, textAlign: 'center' }}>{o.clienteNome}</div>
        <div style={{ flex: 1, borderTop: '1px solid #222', paddingTop: 6, textAlign: 'center' }}>{clinicaNome}</div>
      </div>
    </div>,
    document.body,
  );
}
