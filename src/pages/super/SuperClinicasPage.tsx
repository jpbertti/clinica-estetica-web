import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Building2, Pencil, Plus, Power } from 'lucide-react';
import { clinicasRepo } from '@/repositories/clinicas';
import type { ClinicaModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/cn';

export default function SuperClinicasPage() {
  const navigate = useNavigate();
  const [list, setList] = useState<ClinicaModel[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      setList(await clinicasRepo.listAll());
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao carregar clínicas.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggleAtivo = async (c: ClinicaModel) => {
    try {
      await clinicasRepo.update(c.id, { ativo: !c.ativo });
      toast.success(c.ativo ? 'Clínica desativada.' : 'Clínica ativada.');
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao alterar status.');
    }
  };

  return (
    <div>
      <PageHeader
        title="Clínicas"
        subtitle={`${list.length} ${list.length === 1 ? 'cadastrada' : 'cadastradas'}`}
        actions={
          <Button
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => navigate('/super/clinicas/novo')}
          >
            Nova clínica
          </Button>
        }
      />

      {loading ? (
        <Loading />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-10 w-10" />}
          title="Nenhuma clínica cadastrada"
          action={
            <Button onClick={() => navigate('/super/clinicas/novo')}>Cadastrar a primeira</Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((c) => (
            <Card key={c.id} className={cn(!c.ativo && 'opacity-60')}>
              <div className="flex items-start gap-3">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-divider bg-soft-green">
                  {c.logoUrl ? (
                    <img src={c.logoUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Building2 className="h-7 w-7 text-primary" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-base font-bold text-primary">
                    {c.nomeComercial}
                  </p>
                  <p className="truncate text-xs text-ink-muted">/c/{c.slug}</p>
                  {(c.cidade || c.uf) && (
                    <p className="truncate text-xs text-ink-muted">
                      {c.cidade}
                      {c.uf ? `, ${c.uf}` : ''}
                    </p>
                  )}
                  {!c.ativo && (
                    <Badge tone="error" className="mt-2">
                      INATIVA
                    </Badge>
                  )}
                </div>
              </div>
              <div className="mt-3 flex items-center justify-end gap-1">
                <button
                  onClick={() => navigate(`/super/clinicas/${c.id}`)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold text-primary hover:bg-bg"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar
                </button>
                <button
                  onClick={() => toggleAtivo(c)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold hover:bg-bg',
                    c.ativo ? 'text-status-warning' : 'text-status-success',
                  )}
                >
                  <Power className="h-3.5 w-3.5" />
                  {c.ativo ? 'Desativar' : 'Ativar'}
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
