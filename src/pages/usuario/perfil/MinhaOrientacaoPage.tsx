// Uma orientação (14.4): o texto completo, os produtos para usar em casa,
// imprimir e falar com a clínica. Abrir marca como lida.
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { HeartPulse, Printer } from 'lucide-react';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { orientacoesRepo } from '@/repositories/orientacoes';
import { configuracoesRepo } from '@/repositories/configuracoes';
import { LeituraOrientacao } from '@/features/orientacoes/LeituraOrientacao';
import { OrientacaoPrint } from '@/features/orientacoes/OrientacaoPrint';
import { linkWhatsApp } from '@/utils/links';
import { captureError } from '@/lib/monitoring';
import { useAuth } from '@/stores/auth';
import { useT, useI18n } from '@/i18n';
import { Skeleton } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { TopoFolhas } from '@/components/common/TopoFolhas';
import { EmptyState } from '@/components/common/EmptyState';

export default function MinhaOrientacaoPage() {
  const { id = '' } = useParams<{ id: string }>();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const nome = useAuth((s) => s.userNome);

  const { data, isLoading } = useQuery({
    queryKey: ['cliente', 'orientacao', id],
    enabled: !!id,
    queryFn: async () => {
      const o = await orientacoesRepo.porId(id);
      if (!o) return null;
      if (!o.lidaEm) orientacoesRepo.marcarLida(o.id).catch((e) => captureError(e, { onde: 'orientacoes.marcarLida' }));
      const info = await configuracoesRepo.infoPublica(o.clinicaId).catch(() => null);
      return { o, whatsapp: linkWhatsApp(info?.whatsapp ?? info?.telefone_fixo ?? null) };
    },
  });

  const o = data?.o;
  const dia = o ? new Date(o.dataAtendimento ?? o.criadoEm).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' }) : '';

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="mx-auto w-full max-w-6xl flex-1">
        <TopoFolhas titulo={t('orientacoes.lerTitulo')} voltar="/minhas-orientacoes" />
        <div className="gutter">
          <div className="py-6">
            {isLoading ? (
              <Skeleton className="h-64 w-full rounded-2xl" />
            ) : !o ? (
              <EmptyState icon={<HeartPulse />} title={t('orientacoes.naoEncontradaTitulo')} description={t('orientacoes.naoEncontradaDesc')} />
            ) : (
              <div className="rounded-2xl bg-bg-card p-6 shadow-card sm:p-8">
                <LeituraOrientacao
                  como="h2"
                  titulo={o.titulo}
                  meta={[o.clinicaNome, dia, o.profissionalNome].filter(Boolean).join(' · ')}
                  texto={o.texto}
                  produtos={o.produtos}
                />
                <div className="mt-6 flex flex-wrap gap-2 border-t border-divider pt-6">
                  {data?.whatsapp && (
                    <Button leftIcon={<WhatsAppIcon className="h-4 w-4" />} onClick={() => window.open(data.whatsapp as string, '_blank', 'noopener,noreferrer')}>
                      {t('orientacoes.falarClinica')}
                    </Button>
                  )}
                  <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
                    {t('orientacoes.imprimir')}
                  </Button>
                </div>
                <OrientacaoPrint o={o} clienteNome={nome} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
