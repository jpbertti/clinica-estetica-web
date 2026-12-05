import { Link } from 'react-router-dom';
import { acordoDados } from '@/features/legal/documentos';
import { DocumentoLegal } from './DocumentoLegal';

export default function AcordoDadosPage() {
  return (
    <DocumentoLegal
      doc={acordoDados()}
      rodape={
        <>
          Este Acordo faz parte dos{' '}
          <Link to="/termos-clinica" className="font-semibold text-primary hover:underline">
            Termos de Uso para clínicas
          </Link>
          .
        </>
      }
    />
  );
}
