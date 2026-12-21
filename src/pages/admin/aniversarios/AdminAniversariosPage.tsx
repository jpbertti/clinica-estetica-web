// Aniversários (12.3): tela própria no menu. Quem faz aniversário hoje e nos
// próximos dias, os parabéns (WhatsApp ou app) e o presente da clínica.
// Admin sempre; profissional com a permissão 'clientes'.
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { useT } from '@/i18n';
import { AbaAniversariantes } from '@/features/aniversarios/AbaAniversariantes';

export default function AdminAniversariosPage() {
  const t = useT();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const profBack = useProfBack();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const isAdmin = useAuth((s) => s.isAdmin)();

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={profBack} title={t('aniversarios.tituloPagina')} subtitle={t('aniversarios.subtituloPagina')} />
      {clinicaAtivaId && <AbaAniversariantes clinicaId={clinicaAtivaId} base={base} isAdmin={isAdmin} />}
    </div>
  );
}
