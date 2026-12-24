import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { anamneseRepo } from '@/repositories';
import type { FichaAnamneseModel } from '@/types/models';
import { useT, useI18n } from '@/i18n';
import { Skeleton } from '@/components/ui/Spinner';
import { MenuList, MenuItem } from '@/components/ui/MenuList';
import { TopoFolhas } from '@/components/common/TopoFolhas';
import { EmptyState } from '@/components/common/EmptyState';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioFichasCliente = iconeSistema('vazio-fichas-cliente');

const EMPTY: FichaAnamneseModel[] = [];

export default function MinhasFichasPage() {
  const { userId } = useAuth();
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);

  const { data: items = EMPTY, isLoading: loading } = useQuery({
    queryKey: ['cliente', 'fichas', userId],
    enabled: !!userId,
    queryFn: () => anamneseRepo.listByClient(userId as string),
  });

  const data = (iso?: string | null) =>
    iso &&
    new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '');

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="mx-auto w-full max-w-6xl flex-1">
        <TopoFolhas titulo={t('appCliente.fichas.title')} />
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
            <EmptyState icon={<VazioFichasCliente />} title={t('appCliente.fichas.emptyTitle')} description={t('appCliente.fichas.emptyDesc')} />
          ) : (
            <MenuList>
              {items.map((f) => (
                <MenuItem
                  key={f.id}
                  icone={<ClipboardList />}
                  titulo={`${t('agendamentoDetalhe.formPrefix')}${f.modeloNome ?? f.tipo}`}
                  descricao={[f.servicoNome, data(f.dataHora ?? f.criadoEm), f.profissionalNome]
                    .filter(Boolean)
                    .join(' · ')}
                  onClick={() => navigate(`/minha-ficha/${f.id}`)}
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
