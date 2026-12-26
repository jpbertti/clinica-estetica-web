// Pedidos das clínicas que querem a pessoa como cliente: aceitar ou recusar
// num lugar fixo do menu (além do aviso e do cartão da tela inicial).
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { ShieldCheck } from 'lucide-react';
import { clientsRepo } from '@/repositories/clients';
import { PEDIDOS_VINCULO_KEY, PedidosVinculoCard } from '@/components/common/PedidosVinculoCard';
import { TopoFolhas } from '@/components/common/TopoFolhas';
import { EmptyState } from '@/components/common/EmptyState';
import { Loading } from '@/components/common/Loading';
import { humanizeError } from '@/lib/errors';
import { useT } from '@/i18n';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Clinicas = iconeSistema('clinicas');

export default function PedidosClinicasPage() {
  const t = useT();
  const navigate = useNavigate();
  const { data, isLoading, error } = useQuery({
    ...DE_APOIO,
    queryKey: PEDIDOS_VINCULO_KEY,
    queryFn: () => clientsRepo.meusPedidosVinculo(),
    staleTime: 60_000,
  });

  return (
    <div className="-mx-4 -mt-6 md:-mx-6 lg:-mx-8">
    <div className="mx-auto w-full max-w-6xl">
      <TopoFolhas voltar={() => navigate('/perfil')} titulo={t('pedidosVinculo.title')} />
      <div className="gutter pt-6">
      <p className="mb-6 flex items-start gap-2 text-sm text-ink-muted">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        {t('pedidosVinculo.pageHint')}
      </p>
      {isLoading ? (
        <Loading />
      ) : error ? (
        <p className="text-sm text-status-error">{humanizeError(error, t('pedidosVinculo.loadError'))}</p>
      ) : !data?.length ? (
        <EmptyState icon={<Clinicas />} title={t('pedidosVinculo.empty')} description={t('pedidosVinculo.emptyHint')} />
      ) : (
        <PedidosVinculoCard semTitulo />
      )}
      </div>
    </div>
    </div>
  );
}
