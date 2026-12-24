import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileSignature } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { termosAssinadosRepo } from '@/repositories';
import type { TermoAssinadoModel } from '@/types/models';
import { dataBR } from '@/utils/format';
import { useT } from '@/i18n';
import { Skeleton } from '@/components/ui/Spinner';
import { MenuList, MenuItem } from '@/components/ui/MenuList';
import { TopoFolhas } from '@/components/common/TopoFolhas';
import { EmptyState } from '@/components/common/EmptyState';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioTermos = iconeSistema('vazio-termos');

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
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="mx-auto w-full max-w-6xl flex-1">
        <TopoFolhas titulo={t('appCliente.termos.title')} />
        <div className="gutter">

        <div className="py-6">
          {loading ? (
            <div className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {[0, 1].map((i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-3">
                  <Skeleton className="h-10 w-10 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-32 rounded-full" />
                    <Skeleton className="h-3 w-48 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState icon={<VazioTermos />} title={t('appCliente.termos.emptyTitle')} description={t('appCliente.termos.emptyDesc')} />
          ) : (
            <MenuList>
              {items.map((termo) => (
                <MenuItem
                  key={termo.id}
                  icone={<FileSignature />}
                  titulo={termo.titulo}
                  descricao={[termo.invalidadoEm ? t('appCliente.termos.invalidated') : null, termo.servicoNome, dataBR(termo.assinadoEm)].filter(Boolean).join(' · ')}
                  onClick={() => navigate(`/meu-termo/${termo.id}`)}
                />
              ))}
            </MenuList>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
