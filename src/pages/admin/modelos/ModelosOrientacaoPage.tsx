// Modelos de orientações pós-procedimento (14.4). Cada modelo vale para os
// serviços escolhidos: quando o atendimento é concluído, a cliente recebe.
// Admin e profissional criam; muda o admin ou quem criou.
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { HeartPulse, Sparkles } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { orientacoesRepo } from '@/repositories/orientacoes';
import { servicesRepo } from '@/repositories/services';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { EXEMPLOS, type ModeloOrientacao } from '@/features/orientacoes/orientacoes';
import { useT } from '@/i18n';

const Orientacao = iconeSistema('orientacao-pos-atendimento');
const Adicionar = iconeSistema('adicionar');

const VAZIO: ModeloOrientacao[] = [];

export default function ModelosOrientacaoPage() {
  const navigate = useNavigate();
  const t = useT();
  const profBack = useProfBack();
  const isProf = useLocation().pathname.startsWith('/profissional');
  const base = isProf ? '/profissional/modelos-orientacao' : '/admin/modelos-orientacao';
  const clinicaId = useAuth((s) => s.clinicaAtivaId);

  const { data, isLoading } = useQuery({
    queryKey: ['orientacoes', 'modelos', clinicaId],
    enabled: !!clinicaId,
    queryFn: async () => {
      const [modelos, servicos] = await Promise.all([
        orientacoesRepo.modelos(clinicaId as string),
        servicesRepo.listAll(clinicaId as string),
      ]);
      return { modelos, nomes: new Map(servicos.map((s) => [s.id, s.nome])) };
    },
  });
  const modelos = data?.modelos ?? VAZIO;

  if (isLoading) return <Loading />;

  const novo = t('orientacoes.novoModelo');
  const detalhe = (m: ModeloOrientacao) => {
    const servicos = m.servicoIds.map((id) => data?.nomes.get(id)).filter(Boolean);
    if (!m.ativo) return t('orientacoes.desligado');
    if (servicos.length === 0) return t('orientacoes.semServico');
    return servicos.join(', ');
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={profBack ?? '/admin/configuracoes'}
        title={t('orientacoes.modelosTitulo')}
        subtitle={t('orientacoes.modelosSub')}
        actions={
          <Button leftIcon={<Adicionar />} onClick={() => navigate(`${base}/novo`)} aria-label={novo}>
            <span className="hidden sm:inline">{novo}</span>
          </Button>
        }
      />

      {modelos.length === 0 ? (
        <EmptyState
          icon={<HeartPulse />}
          title={t('orientacoes.vazioTitulo')}
          description={t('orientacoes.vazioDesc')}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {EXEMPLOS.map((ex, i) => (
                <Button
                  key={ex.titulo}
                  variant="outline"
                  leftIcon={<Sparkles className="h-4 w-4" />}
                  onClick={() => navigate(`${base}/novo?exemplo=${i}`)}
                >
                  {ex.titulo}
                </Button>
              ))}
            </div>
          }
        />
      ) : (
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
          {modelos.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => navigate(`${base}/${m.id}`)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-fast hover:bg-bg focus-visible:bg-bg focus-visible:outline-none"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft-green text-primary [&>svg]:h-5 [&>svg]:w-5">
                  <Orientacao />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-lg font-bold text-primary">{m.titulo}</span>
                  <span className="block truncate text-sm text-ink-muted">{detalhe(m)}</span>
                </span>
                {!m.compartilhado && (
                  <span className="shrink-0 rounded-full bg-bg px-2 py-0.5 text-xs font-semibold text-ink-muted">
                    {t('orientacoes.soMeu')}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
