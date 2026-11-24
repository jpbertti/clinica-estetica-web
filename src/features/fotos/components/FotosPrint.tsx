import { createPortal } from 'react-dom';
import type { FotoArquivoModel } from '@/types/models';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';

interface Props {
  titulo: string;
  regiao?: string | null;
  dataSessao?: string | null;
  antes: FotoArquivoModel[];
  depois: FotoArquivoModel[];
  clinicaNome?: string | null;
  logoUrl?: string | null;
  criadoEm?: string | null;
}

function formatData(iso?: string | null): string {
  if (!iso) return 'Sem data';
  // dataSessao vem como 'YYYY-MM-DD'; trata sem fuso para não voltar um dia
  const d = iso.length === 10 ? new Date(`${iso}T00:00:00`) : new Date(iso);
  return d.toLocaleDateString('pt-BR');
}

function Coluna({ titulo, fotos }: { titulo: string; fotos: FotoArquivoModel[] }) {
  return (
    <div style={{ flex: 1 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: COLOR_PRIMARY, marginBottom: 6 }}>{titulo}</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        {fotos.map((f) => (
          <div key={f.id}>
            {f.url && (
              <img
                src={f.url}
                alt={f.legenda ?? titulo}
                style={{ width: '100%', height: 160, objectFit: 'cover', borderRadius: 6 }}
              />
            )}
            {f.legenda && <div style={{ fontSize: 9, color: '#666', marginTop: 2 }}>{f.legenda}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Layout A4 das fotos antes/depois para impressão (portal no body; revelado só na impressão). */
export function FotosPrint({ titulo, regiao, dataSessao, antes, depois, clinicaNome, logoUrl, criadoEm }: Props) {
  return createPortal(
    <div className="ficha-print" style={{ color: '#222', fontFamily: 'Inter, sans-serif' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700, color: COLOR_PRIMARY }}>{titulo}</div>
          <div style={{ fontSize: 11, color: '#666' }}>
            {regiao ? `${regiao} · ` : ''}
            {dataSessao ? `Sessão em ${formatData(dataSessao)}` : ''}
          </div>
        </div>
        {logoUrl ? (
          <img src={logoUrl} alt="" style={{ height: 52, objectFit: 'contain' }} />
        ) : (
          <div style={{ fontWeight: 700, color: COLOR_PRIMARY }}>{clinicaNome}</div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 16 }}>
        <Coluna titulo="Antes" fotos={antes} />
        <Coluna titulo="Depois" fotos={depois} />
      </div>

      <div
        style={{
          marginTop: 24, borderTop: `1px solid ${COLOR_ACCENT}`, paddingTop: 6,
          display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#666',
        }}
      >
        <span>{clinicaNome ?? ''}</span>
        <span>Registrado em {formatData(criadoEm)} · Impresso em {new Date().toLocaleDateString('pt-BR')}</span>
      </div>
    </div>,
    document.body
  );
}
