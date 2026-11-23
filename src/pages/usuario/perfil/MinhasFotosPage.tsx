import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Images } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { fotosAntesDepoisRepo } from '@/repositories';
import type { FotoSessaoModel } from '@/types/models';
import { dateBR } from '@/utils/format';
import { useT } from '@/i18n';
import { Spinner } from '@/components/ui/Spinner';
import { MenuList, MenuItem } from '@/components/ui/MenuList';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';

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
    <div className="-mx-4 -mt-6 min-h-[calc(100dvh-80px)] md:-mx-6 lg:-mx-8 bg-bg">
      <div className="mx-auto w-full max-w-6xl pb-10">
        <div className="gutter pt-6">
          <PageHeader back title={t('cli.fotos.title')} className="mb-0" />
        </div>

        <div className="px-4 py-4 md:px-6 lg:px-8">
          {loading ? (
            <Loading />
          ) : items.length === 0 ? (
            <EmptyState icon={<Images />} title={t('cli.fotos.emptyTitle')} description={t('cli.fotos.emptyDesc')} />
          ) : (
            <MenuList>
              {items.map((s) => {
                const capa = (s.arquivos ?? []).find((a) => a.url)?.url ?? null;
                return (
                  <MenuItem
                    key={s.id}
                    icone={capa ? <img loading="lazy" decoding="async" src={capa} alt="" /> : <Images />}
                    titulo={s.titulo}
                    descricao={[s.regiao, dateBR(s.dataSessao ?? s.criadoEm)].filter(Boolean).join(' · ')}
                    onClick={() => navigate(`/minha-foto/${s.id}`)}
                  />
                );
              })}
            </MenuList>
          )}
        </div>
      </div>
    </div>
  );
}
