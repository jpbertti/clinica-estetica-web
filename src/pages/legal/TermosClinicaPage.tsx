import { Link } from 'react-router-dom';
import { termosClinica } from '@/features/legal/documentos';
import { DocumentoLegal } from './DocumentoLegal';

export default function TermosClinicaPage() {
  return (
    <DocumentoLegal
      doc={termosClinica()}
      rodape={
        <>
          Veja também o{' '}
          <Link to="/dpa" className="font-semibold text-primary hover:underline">
            Acordo de Tratamento de Dados
          </Link>{' '}
          e a{' '}
          <Link to="/privacidade" className="font-semibold text-primary hover:underline">
            Política de Privacidade
          </Link>
          .
        </>
      }
    />
  );
}
