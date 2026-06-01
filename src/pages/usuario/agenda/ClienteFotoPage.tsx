import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import { fotosAntesDepoisRepo } from '@/repositories';
import { useAppConfig } from '@/stores/appConfig';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import type { FotoSessaoModel } from '@/types/models';
import { FotosGaleria } from '@/features/fotos/components/FotosGaleria';
import { FotosPrint } from '@/features/fotos/components/FotosPrint';
import { dateBR } from '@/utils/format';

export default function ClienteFotoPage() {
  const { sessaoId = '' } = useParams<{ sessaoId: string }>();
  const navigate = useNavigate();
  const { nomeComercial, logoUrl } = useAppConfig();
  const [sessao, setSessao] = useState<FotoSessaoModel | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    fotosAntesDepoisRepo
      .getById(sessaoId)
      .then((s) => { if (!cancel) setSessao(s); })
      .catch((e: any) => { if (!cancel) toast.error(e?.message ?? 'Erro ao carregar fotos.'); })
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [sessaoId]);

  if (loading) return <Loading />;
  if (!sessao) {
    return (
      <div className="p-6">
        <EmptyState title="Sessão de fotos não encontrada." />
        <button onClick={() => navigate('/agenda')} className="mt-3 text-primary underline">Voltar</button>
      </div>
    );
  }

  const arquivos = sessao.arquivos ?? [];
  const antes = arquivos.filter((a) => a.momento === 'antes');
  const depois = arquivos.filter((a) => a.momento === 'depois');

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={sessao.titulo}
        subtitle={[sessao.regiao, sessao.servicoNome].filter(Boolean).join(' · ') || undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(-1)}>
              Voltar
            </Button>
            <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
              Imprimir
            </Button>
          </div>
        }
      />

      {(sessao.servicoNome || sessao.profissionalNome || sessao.dataSessao) && (
        <div className="mb-4 grid gap-2 rounded-lg border border-divider bg-bg-card p-4 text-sm sm:grid-cols-3">
          {sessao.servicoNome && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">Atendimento</p>
              <p className="text-ink">{sessao.servicoNome}</p>
            </div>
          )}
          {sessao.profissionalNome && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">Profissional</p>
              <p className="text-ink">{sessao.profissionalNome}</p>
            </div>
          )}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">Sessão</p>
            <p className="text-ink">{dateBR(sessao.dataSessao ?? sessao.criadoEm)}</p>
          </div>
        </div>
      )}

      {sessao.descricao && (
        <Card className="mb-4">
          <p className="whitespace-pre-line text-sm text-ink">{sessao.descricao}</p>
        </Card>
      )}

      <Card>
        <FotosGaleria arquivos={arquivos} />
      </Card>

      <FotosPrint
        titulo={sessao.titulo}
        regiao={sessao.regiao}
        dataSessao={sessao.dataSessao}
        antes={antes}
        depois={depois}
        clinicaNome={nomeComercial}
        logoUrl={logoUrl}
        criadoEm={sessao.criadoEm}
      />
    </div>
  );
}
