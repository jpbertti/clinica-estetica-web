// Orientações em A4 (via window.print), no layout do orçamento. Fica escondido
// na tela (.ficha-print) e só aparece na impressão: nome da clínica, para quem,
// a profissional, a data e uma linha para assinatura.
import { createPortal } from 'react-dom';
import { COLOR_ACCENT, COLOR_PRIMARY } from '@/theme/tokens';
import { useT } from '@/i18n';
import { blocosDoTexto, type OrientacaoEnviada } from './orientacoes';

export function OrientacaoPrint({ o, clienteNome }: { o: OrientacaoEnviada; clienteNome?: string | null }) {
  const t = useT();
  const data = o.dataAtendimento ?? o.criadoEm;
  const dia = new Date(data).toLocaleDateString('pt-BR');

  return createPortal(
    <div className="ficha-print" style={{ color: '#222', fontFamily: 'Inter, sans-serif', fontSize: 13 }}>
      <div style={{ borderBottom: `2px solid ${COLOR_ACCENT}`, paddingBottom: 12, marginBottom: 16 }}>
        <div style={{ fontWeight: 700, color: COLOR_PRIMARY, fontSize: 14 }}>{o.clinicaNome}</div>
        <div style={{ fontSize: 20, fontWeight: 700, color: COLOR_PRIMARY, marginTop: 4 }}>{o.titulo}</div>
        <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>
          {[clienteNome && t('orientacoes.printPara', { nome: clienteNome }), o.servicoNome, o.profissionalNome, dia]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </div>

      {blocosDoTexto(o.texto).map((b, i) =>
        b.tipo === 'lista' ? (
          <ul key={i} style={{ margin: '0 0 10px', paddingLeft: 20 }}>
            {b.itens.map((item, j) => (
              <li key={j} style={{ marginBottom: 4 }}>{item}</li>
            ))}
          </ul>
        ) : (
          <p key={i} style={{ margin: '0 0 10px', lineHeight: 1.5 }}>{b.texto}</p>
        ),
      )}

      {o.produtos.length > 0 && (
        <>
          <div style={{ fontWeight: 700, color: COLOR_PRIMARY, margin: '18px 0 6px' }}>{t('orientacoes.paraCasa')}</div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              {o.produtos.map((p, i) => (
                <tr key={i}>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #eee', fontWeight: 600, width: '38%', verticalAlign: 'top' }}>
                    {p.nome}
                  </td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #eee', color: '#444', verticalAlign: 'top' }}>{p.uso}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <div style={{ marginTop: 64, marginLeft: 'auto', width: '60%', borderTop: '1px solid #444', paddingTop: 4, textAlign: 'center', fontSize: 12, color: '#666' }}>
        {o.profissionalNome ?? o.clinicaNome}
      </div>
    </div>,
    document.body,
  );
}
