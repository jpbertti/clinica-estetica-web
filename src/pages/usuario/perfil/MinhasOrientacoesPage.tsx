// Minhas orientações (14.4): os cuidados depois de cada atendimento, que as
// clínicas mandam quando o atendimento é concluído. O toque abre o texto.
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { HeartPulse } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { orientacoesRepo } from '@/repositories/orientacoes';
import type { OrientacaoEnviada } from '@/features/orientacoes/orientacoes';
import { useT, useI18n } from '@/i18n';
import { Skeleton } from '@/components/ui/Spinner';
import { MenuList, MenuItem } from '@/components/ui/MenuList';
import { TopoFolhas } from '@/components/common/TopoFolhas';
import { EmptyState } from '@/components/common/EmptyState';
import { iconeSistema } from '@/components/icons/IconeSistema';

const OrientacaoPosAtendimento = iconeSistema('orientacao-pos-atendimento');

const VAZIO: OrientacaoEnviada[] = [];

export default function MinhasOrientacoesPage() {
  const { userId } = useAuth();
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { data: itens = VAZIO, isLoading } = useQuery({
    queryKey: ['cliente', 'orientacoes', userId],
    enabled: !!userId,
    queryFn: () => orientacoesRepo.minhas(userId as string),
  });
  const data = (iso: string) =>
    new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '');

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="mx-auto w-full max-w-6xl flex-1">
        <TopoFolhas titulo={t('orientacoes.minhasTitulo')} />
        <div className="gutter">
          <div className="py-6">
            {isLoading ? (
              <div className="space-y-3">
                {[0, 1].map((i) => (
                  <Skeleton key={i} className="h-16 w-full rounded-2xl" />
                ))}
              </div>
            ) : itens.length === 0 ? (
              <EmptyState icon={<OrientacaoPosAtendimento />} title={t('orientacoes.minhasVazioTitulo')} description={t('orientacoes.minhasVazioDesc')} />
            ) : (
              <MenuList>
                {itens.map((o) => (
                  <MenuItem
                    key={o.id}
                    icone={<HeartPulse />}
                    titulo={o.titulo}
                    descricao={[
                      o.lidaEm ? null : t('orientacoes.nova'),
                      o.clinicaNome,
                      data(o.dataAtendimento ?? o.criadoEm),
                    ].filter(Boolean).join(' · ')}
                    onClick={() => navigate(`/minhas-orientacoes/${o.id}`)}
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
