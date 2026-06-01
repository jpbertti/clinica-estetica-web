import { createPortal } from 'react-dom';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';

interface Props {
  titulo: string;
  conteudo: string;
  assinanteNome: string;
  assinaturaImagem?: string | null;
  clinicaNome?: string | null;
  logoUrl?: string | null;
  assinadoEm?: string | null;
}

function formatDataHora(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** Layout A4 do termo para impressão (portal no body; revelado só na impressão). */
export function TermoPrint({ titulo, conteudo, assinanteNome, assinaturaImagem, clinicaNome, logoUrl, assinadoEm }: Props) {
  const assinadoLabel = formatDataHora(assinadoEm);
  const impressoLabel = formatDataHora(null);
  return createPortal(
    <div className="ficha-print" style={{ color: '#222', fontFamily: 'Inter, sans-serif' }}>
      {/* Cabeçalho */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <div style={{ fontSize: 20, fontWeight: 700, color: COLOR_PRIMARY }}>{titulo}</div>
        {logoUrl ? (
          <img src={logoUrl} alt="" style={{ height: 52, objectFit: 'contain' }} />
        ) : (
          <div style={{ fontWeight: 700, color: COLOR_PRIMARY }}>{clinicaNome}</div>
        )}
      </div>

      {/* Texto do termo (preserva quebras de linha) */}
      <div style={{ whiteSpace: 'pre-wrap', fontSize: 12, lineHeight: 1.6, textAlign: 'justify' }}>
        {conteudo}
      </div>

      {/* Assinatura */}
      <div style={{ marginTop: 36 }}>
        {assinaturaImagem && (
          <img src={assinaturaImagem} alt="Assinatura" style={{ height: 90, objectFit: 'contain' }} />
        )}
        <div style={{ borderTop: '1px solid #333', width: 280, paddingTop: 4, marginTop: 4, fontSize: 12 }}>
          {assinanteNome}
        </div>
      </div>

      {/* Rodapé */}
      <div
        style={{
          marginTop: 24, borderTop: `1px solid ${COLOR_ACCENT}`, paddingTop: 6,
          display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#666',
        }}
      >
        <span>{clinicaNome ?? ''}</span>
        <span>Assinado em {assinadoLabel} · Impresso em {impressoLabel}</span>
      </div>
    </div>,
    document.body
  );
}
