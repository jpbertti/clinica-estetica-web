import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileSignature } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { termosAssinadosRepo } from '@/repositories';
import type { TermoAssinadoModel } from '@/types/models';
import { dateBR } from '@/utils/format';
import { useT } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';
import { MenuList, MenuItem } from '@/components/ui/MenuList';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';

const EMPTY: TermoAssinadoModel[] = [];


export default function MeusTermosPage() {
  const { userId } = useAuth();
  const navigate = useNavigate();
  const t = useT();

  const { data: items = EMPTY, isLoading: loading } = useQuery({
    queryKey: ['cliente', 'termos', userId],
    enabled: !!userId,
    queryFn: () => termosAssinadosRepo.listByClient(userId as string),
  });

  return (
    <div className="-mx-4 -mt-6 min-h-[calc(100dvh-80px)] md:-mx-6 lg:-mx-8 bg-bg">
      <div className="mx-auto w-full max-w-6xl pb-10">
        <div className="gutter pt-6">
          <PageHeader back title={t('cli.termos.title')} className="mb-0" />
        </div>

        <div className="px-4 py-4 md:px-6 lg:px-8">
          {loading ? (
            <Loading />
          ) : items.length === 0 ? (
            <EmptyState icon={<FileSignature />} title={t('cli.termos.emptyTitle')} description={t('cli.termos.emptyDesc')} />
          ) : (
            <MenuList>
              {items.map((termo) => (
                <MenuItem
                  key={termo.id}
                  icone={<FileSignature />}
                  titulo={termo.titulo}
                  descricao={[termo.servicoNome, dateBR(termo.assinadoEm)].filter(Boolean).join(' · ')}
                  onClick={() => navigate(`/meu-termo/${termo.id}`)}
                />
              ))}
            </MenuList>
          )}
        </div>
      </div>
    </div>
  );
}
