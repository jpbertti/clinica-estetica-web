import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Images } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { fotosAntesDepoisRepo } from '@/repositories';
import type { FotoSessaoModel } from '@/types/models';
import { dataBR } from '@/utils/format';
import { useT } from '@/i18n';
import { Skeleton } from '@/components/ui/Spinner';
import { MenuList, MenuItem } from '@/components/ui/MenuList';
import { TopoFolhas } from '@/components/common/TopoFolhas';
import { EmptyState } from '@/components/common/EmptyState';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioFotos = iconeSistema('vazio-fotos');

const EMPTY: FotoSessaoModel[] = [];

export default function MinhasFotosPage() {
  const { userId } = useAuth();
  const navigate = useNavigate();
  const t = useT();

  const { data: items = EMPTY, isLoading: loading } = useQuery({
    queryKey: ['cliente', 'fotos', userId],
    enabled: !!userId,
    queryFn: () => fotosAntesDepoisRepo.listByClient(userId as string),
  });

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="mx-auto w-full max-w-6xl flex-1">
        <TopoFolhas titulo={t('appCliente.fotos.title')} />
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
            <EmptyState icon={<VazioFotos />} title={t('appCliente.fotos.emptyTitle')} description={t('appCliente.fotos.emptyDesc')} />
          ) : (
            <MenuList>
              {items.map((s) => {
                const capa = (s.arquivos ?? []).find((a) => a.url)?.url ?? null;
                return (
                  <MenuItem
                    key={s.id}
                    icone={capa ? <img loading="lazy" decoding="async" src={capa} alt="" /> : <Images />}
                    titulo={s.titulo}
                    descricao={[s.regiao, dataBR(s.dataSessao ?? s.criadoEm)].filter(Boolean).join(' · ')}
                    onClick={() => navigate(`/minha-foto/${s.id}`)}
                  />
                );
              })}
            </MenuList>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
