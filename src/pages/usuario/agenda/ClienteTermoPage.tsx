import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import { termosAssinadosRepo } from '@/repositories';
import { useAppConfig } from '@/stores/appConfig';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import type { TermoAssinadoModel } from '@/types/models';
import { TermoPrint } from '@/features/termos/components/TermoPrint';
import { dateTimeBR } from '@/utils/format';
import { useT } from '@/i18n';

export default function ClienteTermoPage() {
  const { termoId = '' } = useParams<{ termoId: string }>();
  const navigate = useNavigate();
  const t = useT();
  const { nomeComercial, logoUrl } = useAppConfig();
  const [termo, setTermo] = useState<TermoAssinadoModel | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    termosAssinadosRepo
      .getById(termoId)
      .then((t) => { if (!cancel) setTermo(t); })
      .catch((e: any) => { if (!cancel) toast.error(e?.message ?? t('cli.termoView.loadError')); })
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termoId]);

  if (loading) return <Loading />;
  if (!termo) {
    return (
      <div className="p-6">
        <EmptyState title={t('cli.termoView.notFound')} />
        <button onClick={() => navigate('/agenda')} className="mt-3 text-primary underline">{t('common.voltar')}</button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={termo.titulo}
        subtitle={termo.servicoNome ?? undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(-1)}>
              {t('common.voltar')}
            </Button>
            <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
              {t('apd.print')}
            </Button>
          </div>
        }
      />

      {(termo.servicoNome || termo.profissionalNome || termo.dataHora) && (
        <div className="mb-4 grid gap-2 rounded-lg border border-divider bg-bg-card p-4 text-sm sm:grid-cols-3">
          {termo.servicoNome && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">{t('common.atendimento')}</p>
              <p className="text-ink">{termo.servicoNome}</p>
            </div>
          )}
          {termo.profissionalNome && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">{t('common.profissional')}</p>
              <p className="text-ink">{termo.profissionalNome}</p>
            </div>
          )}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">{t('cli.termoView.signedAt')}</p>
            <p className="text-ink">{dateTimeBR(termo.assinadoEm)}</p>
          </div>
        </div>
      )}

      <Card className="space-y-6">
        <div className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{termo.conteudoSnapshot}</div>
        <div className="border-t border-divider pt-4">
          <img src={termo.assinaturaImagem} alt={t('cli.termoView.signatureAlt')} className="h-24 object-contain" />
          <p className="mt-1 border-t border-ink/40 pt-1 text-sm text-ink" style={{ maxWidth: 280 }}>
            {termo.assinanteNome}
          </p>
        </div>
      </Card>

      <TermoPrint
        titulo={termo.titulo}
        conteudo={termo.conteudoSnapshot}
        assinanteNome={termo.assinanteNome}
        assinaturaImagem={termo.assinaturaImagem}
        clinicaNome={nomeComercial}
        logoUrl={logoUrl}
        assinadoEm={termo.assinadoEm}
      />
    </div>
  );
}
